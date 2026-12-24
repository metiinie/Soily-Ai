import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { handleApiRequest } from "../../src/router.js";
import { closeAllSqliteConnectionsForTest, getRepository } from "../../src/data";
import { findLocalUserByEmail } from "../../src/data/sqlite-repo";
import { createBackup, restoreBackup } from "../../scripts/backup-lib.mjs";

const tmpRoots: string[] = [];
const origEnv = { ...process.env };

function makeTmpDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpRoots.push(dir);
  return dir;
}

describe("OPS-02: Encrypted backup, private media verification, retention & health minimization", () => {
  afterEach(() => {
    closeAllSqliteConnectionsForTest();
    process.env = { ...origEnv };
    for (const dir of tmpRoots.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("backs up SQLite + referenced private media, encrypts with AES-256-GCM, and restores cleanly to an isolated host directory", async () => {
    const dataDir = makeTmpDir("soily-ops02-src-");
    const backupRoot = makeTmpDir("soily-ops02-bak-");
    const restorePlainTarget = makeTmpDir("soily-ops02-rest-plain-");
    const restoreEncTarget = makeTmpDir("soily-ops02-rest-enc-");

    closeAllSqliteConnectionsForTest();
    process.env.SOILY_DATA_DIR = dataDir;
    const repo = getRepository();

    const farmer = await findLocalUserByEmail("farmer@soily.demo");
    expect(farmer).toBeTruthy();
    const plots = await repo.listPlots(farmer!.id);
    expect(plots.length).toBeGreaterThan(0);

    // Save an actual private media file and attach it to plot_media
    const mediaBytes = Buffer.from("ops02-verified-soil-photo-bytes", "utf-8");
    const storagePath = await repo.savePrivateFile(
      farmer!.id,
      "soil-check.jpg",
      mediaBytes,
      "image/jpeg"
    );
    await repo.addPlotMedia(farmer!.id, {
      plot_id: plots[0].id,
      kind: "soil_photo",
      storage_path: storagePath,
    });

    // 1. Plain backup & isolated restore
    const plainBak = createBackup({
      dataDir,
      backupRoot,
      requireEncryption: false,
    });
    expect(plainBak.manifest.encrypted).toBe(false);
    expect(plainBak.manifest.media_files_count).toBeGreaterThanOrEqual(1);

    const plainRestored = restoreBackup({
      fromDir: plainBak.targetDir,
      targetDataDir: restorePlainTarget,
    });
    expect(plainRestored.encrypted).toBe(false);
    expect(plainRestored.mediaReferenced).toBeGreaterThanOrEqual(1);
    expect(plainRestored.mediaVerified).toBe(plainRestored.mediaReferenced);
    expect(plainRestored.missingMediaCount).toBe(0);
    expect(
      fs.readFileSync(path.join(restorePlainTarget, "private-media", storagePath), "utf-8")
    ).toBe("ops02-verified-soil-photo-bytes");

    // 2. Encrypted backup: must not leave plaintext soily.db in backup folder
    const encKey = "pilot-strong-backup-key-2026";
    const encBak = createBackup({
      dataDir,
      backupRoot,
      encryptionKey: encKey,
      requireEncryption: true,
    });
    expect(encBak.manifest.encrypted).toBe(true);
    expect(fs.existsSync(path.join(encBak.targetDir, "soily-data.enc"))).toBe(true);
    expect(fs.existsSync(path.join(encBak.targetDir, "soily-data"))).toBe(false);

    // Missing key or wrong key fails closed
    expect(() =>
      restoreBackup({
        fromDir: encBak.targetDir,
        targetDataDir: restoreEncTarget,
      })
    ).toThrow(/encrypted/i);

    expect(() =>
      restoreBackup({
        fromDir: encBak.targetDir,
        targetDataDir: restoreEncTarget,
        encryptionKey: "wrong-encryption-key-2026",
      })
    ).toThrow();

    // Valid key restores SQLite DB + private media intact
    const encRestored = restoreBackup({
      fromDir: encBak.targetDir,
      targetDataDir: restoreEncTarget,
      encryptionKey: encKey,
    });
    expect(encRestored.encrypted).toBe(true);
    expect(encRestored.mediaVerified).toBeGreaterThanOrEqual(1);
    expect(
      fs.readFileSync(path.join(restoreEncTarget, "private-media", storagePath), "utf-8")
    ).toBe("ops02-verified-soil-photo-bytes");

    // Restored SQLite passes PRAGMA integrity_check
    const verifyDb = new DatabaseSync(path.join(restoreEncTarget, "soily.db"), {
      readOnly: true,
    });
    try {
      const integrity = verifyDb.prepare("PRAGMA integrity_check").get() as {
        integrity_check: string;
      };
      expect(integrity.integrity_check).toBe("ok");
    } finally {
      verifyDb.close();
    }
  });

  it("fails closed when a referenced private media file is missing from an unencrypted backup, or when production requires encryption", async () => {
    const dataDir = makeTmpDir("soily-ops02-miss-");
    const backupRoot = makeTmpDir("soily-ops02-miss-bak-");
    const restoreTarget = makeTmpDir("soily-ops02-miss-rest-");

    closeAllSqliteConnectionsForTest();
    process.env.SOILY_DATA_DIR = dataDir;
    const repo = getRepository();

    const farmer = await findLocalUserByEmail("farmer@soily.demo");
    const plots = await repo.listPlots(farmer!.id);
    await repo.addPlotMedia(farmer!.id, {
      plot_id: plots[0].id,
      kind: "soil_photo",
      storage_path: `${farmer!.id}/missing-photo.jpg`,
    });

    expect(() =>
      createBackup({
        dataDir,
        backupRoot,
        requireEncryption: true,
        encryptionKey: "",
      })
    ).toThrow(/SOILY_BACKUP_ENCRYPTION_KEY/);

    const unencBak = createBackup({
      dataDir,
      backupRoot,
      requireEncryption: false,
    });

    expect(() =>
      restoreBackup({
        fromDir: unencBak.targetDir,
        targetDataDir: restoreTarget,
      })
    ).toThrow(/Private media files missing from backup/);
  });

  it("omits usageCaps and internal counters from GET /health in production", async () => {
    process.env.SOILY_ENV = "production";
    const res = await handleApiRequest(new Request("http://127.0.0.1:4000/health"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.ok).toBe(true);
    expect(body.database).toBe("sqlite");
    expect(body.usageCaps).toBeUndefined();
    expect(body.zeroKeyMode).toBeUndefined();
  });

  it("removes stale WAL/SHM/journal sidecar files during restoreBackup so old frames do not taint restored SQLite", async () => {
    const dataDir = makeTmpDir("soily-ops02-wal-src-");
    const backupRoot = makeTmpDir("soily-ops02-wal-bak-");
    const restoreTarget = makeTmpDir("soily-ops02-wal-rest-");

    closeAllSqliteConnectionsForTest();
    process.env.SOILY_DATA_DIR = dataDir;
    await findLocalUserByEmail("farmer@soily.demo");

    const encKey = "pilot-strong-backup-key-2026";
    const bak = createBackup({
      dataDir,
      backupRoot,
      encryptionKey: encKey,
      requireEncryption: true,
    });

    // Plant corrupted stale WAL/SHM/journal sidecars in targetDataDir before restoring
    fs.writeFileSync(path.join(restoreTarget, "soily.db-wal"), "CORRUPT_STALE_WAL_DATA");
    fs.writeFileSync(path.join(restoreTarget, "soily.db-shm"), "CORRUPT_STALE_SHM_DATA");
    fs.writeFileSync(path.join(restoreTarget, "soily.db-journal"), "CORRUPT_STALE_JOURNAL");

    const restored = restoreBackup({
      fromDir: bak.targetDir,
      targetDataDir: restoreTarget,
      encryptionKey: encKey,
    });
    expect(restored.counts.users).toBeGreaterThanOrEqual(4);
    expect(fs.existsSync(path.join(restoreTarget, "soily.db-wal"))).toBe(false);
    expect(fs.existsSync(path.join(restoreTarget, "soily.db-shm"))).toBe(false);
    expect(fs.existsSync(path.join(restoreTarget, "soily.db-journal"))).toBe(false);

    const db = new DatabaseSync(path.join(restoreTarget, "soily.db"), { readOnly: true });
    try {
      const check = db.prepare("PRAGMA integrity_check").get() as { integrity_check: string };
      expect(check.integrity_check).toBe("ok");
    } finally {
      db.close();
    }
  });

  it("sets Secure flag on session cookies when CORS_ORIGIN is HTTPS or SOILY_ENV=production", async () => {
    const dataDir = makeTmpDir("soily-ops02-cookie-");
    closeAllSqliteConnectionsForTest();
    process.env.SOILY_DATA_DIR = dataDir;
    process.env.CORS_ORIGIN = "https://pilot.soily.org";
    process.env.SOILY_ENV = "staging";

    const httpsLogin = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "farmer@soily.demo", password: "demo-password" }),
      })
    );
    expect(httpsLogin.status).toBe(200);
    const httpsCookie = httpsLogin.headers.get("set-cookie") || "";
    expect(httpsCookie).toContain("HttpOnly");
    expect(httpsCookie).toContain("SameSite=Lax");
    expect(httpsCookie).toContain("Secure");

    process.env.CORS_ORIGIN = "http://127.0.0.1:3000";
    process.env.SOILY_ENV = "development";
    const httpLogin = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "farmer@soily.demo", password: "demo-password" }),
      })
    );
    expect(httpLogin.status).toBe(200);
    const httpCookie = httpLogin.headers.get("set-cookie") || "";
    expect(httpCookie).toContain("HttpOnly");
    expect(httpCookie).not.toContain("; Secure");
  });
});
