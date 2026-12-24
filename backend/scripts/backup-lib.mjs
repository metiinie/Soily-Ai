import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { DatabaseSync } from "node:sqlite";

const ARCHIVE_MAGIC = Buffer.from("SOILYBK1", "utf-8"); // 8 bytes

function sha256Buffer(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function sha256File(filePath) {
  return sha256Buffer(fs.readFileSync(filePath));
}

function setRestrictivePermissions(targetPath) {
  try {
    const stat = fs.statSync(targetPath);
    if (stat.isDirectory()) {
      fs.chmodSync(targetPath, 0o700);
      for (const entry of fs.readdirSync(targetPath)) {
        setRestrictivePermissions(path.join(targetPath, entry));
      }
    } else if (stat.isFile()) {
      fs.chmodSync(targetPath, 0o600);
    }
  } catch {
    // Ignore on platforms/filesystems without POSIX chmod
  }
}

function collectFilesRecursive(rootDir, currentDir = rootDir) {
  if (!fs.existsSync(currentDir)) return [];
  const entries = fs.readdirSync(currentDir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  const out = [];
  for (const entry of entries) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFilesRecursive(rootDir, full));
    } else if (entry.isFile()) {
      const rel = path.relative(rootDir, full).split(path.sep).join("/");
      out.push({ relPath: rel, fullPath: full });
    }
  }
  return out;
}

function validateSafeRelPath(relPath) {
  if (!relPath || typeof relPath !== "string") {
    throw new Error("Invalid archive file path");
  }
  if (relPath.startsWith("/") || relPath.startsWith("\\") || path.isAbsolute(relPath)) {
    throw new Error(`Unsafe absolute path in backup archive: ${relPath}`);
  }
  const normalized = path.posix.normalize(relPath);
  if (normalized === ".." || normalized.startsWith("../") || normalized.includes("/../")) {
    throw new Error(`Path traversal detected in backup archive: ${relPath}`);
  }
  return normalized;
}

function packEncryptedArchive(stageDataDir, encryptionKey) {
  const keyStr = encryptionKey.trim();
  if (keyStr.length < 16) {
    throw new Error("SOILY_BACKUP_ENCRYPTION_KEY must be at least 16 characters.");
  }

  const collected = collectFilesRecursive(stageDataDir);
  const archiveJson = JSON.stringify({
    version: 1,
    files: collected.map((f) => ({
      relPath: f.relPath,
      dataBase64: fs.readFileSync(f.fullPath).toString("base64"),
    })),
  });

  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const derivedKey = crypto.scryptSync(keyStr, salt, 32);
  const cipher = crypto.createCipheriv("aes-256-gcm", derivedKey, iv);
  const encryptedBody = Buffer.concat([
    cipher.update(Buffer.from(archiveJson, "utf-8")),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  const payload = Buffer.concat([ARCHIVE_MAGIC, salt, iv, authTag, encryptedBody]);
  return { payload, fileCount: collected.length };
}

function unpackEncryptedArchive(encBuf, destDataDir, encryptionKey) {
  const keyStr = (encryptionKey || "").trim();
  if (keyStr.length < 16) {
    throw new Error(
      "Backup is encrypted; provide SOILY_BACKUP_ENCRYPTION_KEY (>= 16 chars) to restore."
    );
  }
  const minLen = ARCHIVE_MAGIC.length + 16 + 12 + 16;
  if (encBuf.length < minLen) {
    throw new Error("Encrypted backup payload is truncated or invalid.");
  }
  const magic = encBuf.subarray(0, 8);
  if (!magic.equals(ARCHIVE_MAGIC)) {
    throw new Error("Unrecognized encrypted backup format.");
  }
  const salt = encBuf.subarray(8, 24);
  const iv = encBuf.subarray(24, 36);
  const authTag = encBuf.subarray(36, 52);
  const ciphertext = encBuf.subarray(52);

  const derivedKey = crypto.scryptSync(keyStr, salt, 32);
  const decipher = crypto.createDecipheriv("aes-256-gcm", derivedKey, iv);
  decipher.setAuthTag(authTag);

  const plainBuf = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  const parsed = JSON.parse(plainBuf.toString("utf-8"));
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.files)) {
    throw new Error("Decrypted backup archive schema is invalid.");
  }

  fs.mkdirSync(destDataDir, { recursive: true });
  for (const item of parsed.files) {
    const safeRel = validateSafeRelPath(item.relPath);
    const destFile = path.resolve(destDataDir, safeRel);
    const rootResolved = path.resolve(destDataDir);
    if (!destFile.startsWith(rootResolved + path.sep) && destFile !== rootResolved) {
      throw new Error(`Archive path escapes target directory: ${safeRel}`);
    }
    fs.mkdirSync(path.dirname(destFile), { recursive: true });
    fs.writeFileSync(destFile, Buffer.from(String(item.dataBase64 || ""), "base64"));
  }
}

export function pruneOldBackups(backupRoot, retentionDays, keepDirName = "") {
  if (!retentionDays || retentionDays <= 0 || !fs.existsSync(backupRoot)) return [];
  const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const dirs = fs
    .readdirSync(backupRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name.startsWith("soily-backup-"))
    .map((d) => {
      const fullPath = path.join(backupRoot, d.name);
      const stat = fs.statSync(fullPath);
      return { name: d.name, fullPath, mtimeMs: stat.mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  const deleted = [];
  // Always keep at least the latest backup + keepDirName
  for (let i = 1; i < dirs.length; i++) {
    const entry = dirs[i];
    if (entry.name === keepDirName) continue;
    if (entry.mtimeMs < cutoffMs) {
      fs.rmSync(entry.fullPath, { recursive: true, force: true });
      deleted.push(entry.name);
    }
  }
  return deleted;
}

export function createBackup(options = {}) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dataDir = path.resolve(
    options.dataDir || process.env.SOILY_DATA_DIR || path.resolve(process.cwd(), ".soily-data")
  );
  const backupRoot = path.resolve(
    options.backupRoot || process.env.SOILY_BACKUP_DIR || path.resolve(process.cwd(), "backups")
  );
  const rulesSrc = path.resolve(
    options.rulesPath ||
      (process.env.SOILY_RULES_PATH
        ? path.resolve(process.env.SOILY_RULES_PATH)
        : path.resolve(process.cwd(), "data", "agronomy_rules.json"))
  );
  const encryptionKey = (
    options.encryptionKey ??
    process.env.SOILY_BACKUP_ENCRYPTION_KEY ??
    ""
  ).trim();
  const requireEncryption =
    options.requireEncryption ??
    (process.env.SOILY_REQUIRE_ENCRYPTED_BACKUP === "true" ||
      (process.env.SOILY_ENV || process.env.NODE_ENV) === "production");
  const allowEmpty = Boolean(options.allowEmpty);
  const retentionDays = Number(
    options.retentionDays ?? process.env.SOILY_BACKUP_RETENTION_DAYS ?? 0
  );

  if (requireEncryption && !encryptionKey) {
    throw new Error(
      "Encrypted backups are required in production (set SOILY_BACKUP_ENCRYPTION_KEY >= 16 chars)."
    );
  }
  if (encryptionKey && encryptionKey.length < 16) {
    throw new Error("SOILY_BACKUP_ENCRYPTION_KEY must be at least 16 characters.");
  }

  const dbFile = path.join(dataDir, "soily.db");
  const hasSqlite = fs.existsSync(dbFile);
  if (!hasSqlite && !allowEmpty) {
    throw new Error(
      `Missing SQLite database at ${dbFile}. Initialize data or pass --allow-empty for an empty snapshot.`
    );
  }

  fs.mkdirSync(backupRoot, { recursive: true });
  const backupFolderName = `soily-backup-${stamp}-${crypto.randomBytes(2).toString("hex")}`;
  const targetDir = path.join(backupRoot, backupFolderName);
  const stageRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soily-backup-stage-"));
  const stageDataDir = path.join(stageRoot, "soily-data");
  fs.mkdirSync(stageDataDir, { recursive: true });

  try {
    if (hasSqlite) {
      const srcDb = new DatabaseSync(dbFile, { readOnly: true });
      try {
        const destDbFile = path.join(stageDataDir, "soily.db");
        srcDb.exec(`VACUUM INTO '${destDbFile.replace(/'/g, "''")}'`);
      } finally {
        srcDb.close();
      }
      const mediaDir = path.join(dataDir, "private-media");
      if (fs.existsSync(mediaDir)) {
        fs.cpSync(mediaDir, path.join(stageDataDir, "private-media"), { recursive: true });
      }
    } else if (fs.existsSync(dataDir)) {
      fs.cpSync(dataDir, stageDataDir, { recursive: true });
    }

    const stageDbFile = path.join(stageDataDir, "soily.db");
    const dbSha256 = fs.existsSync(stageDbFile) ? sha256File(stageDbFile) : null;
    const mediaStageDir = path.join(stageDataDir, "private-media");
    const mediaFiles = fs.existsSync(mediaStageDir)
      ? collectFilesRecursive(mediaStageDir).filter((f) => !f.relPath.endsWith(".meta.json"))
      : [];

    fs.mkdirSync(targetDir, { recursive: true });
    if (fs.existsSync(rulesSrc)) {
      fs.copyFileSync(rulesSrc, path.join(targetDir, "agronomy_rules.json"));
    }

    let encrypted = false;
    let ciphertextSha256 = null;
    let archivedFileCount = null;

    if (encryptionKey) {
      const packed = packEncryptedArchive(stageDataDir, encryptionKey);
      const encPath = path.join(targetDir, "soily-data.enc");
      fs.writeFileSync(encPath, packed.payload);
      encrypted = true;
      ciphertextSha256 = sha256Buffer(packed.payload);
      archivedFileCount = packed.fileCount;
    } else {
      fs.cpSync(stageDataDir, path.join(targetDir, "soily-data"), { recursive: true });
    }

    const manifest = {
      created_at: new Date().toISOString(),
      env: process.env.SOILY_ENV || process.env.NODE_ENV || "development",
      database: "sqlite",
      rules_path: rulesSrc,
      encrypted,
      ...(encrypted ? { cipher: "aes-256-gcm", kdf: "scrypt", ciphertext_sha256: ciphertextSha256, archived_files: archivedFileCount } : {}),
      db_sha256: dbSha256,
      media_files_count: mediaFiles.length,
    };

    const manifestPath = path.join(targetDir, "manifest.json");
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    setRestrictivePermissions(targetDir);

    const pruned =
      Number.isFinite(retentionDays) && retentionDays > 0
        ? pruneOldBackups(backupRoot, retentionDays, backupFolderName)
        : [];

    return {
      targetDir,
      manifestPath,
      manifest,
      pruned,
    };
  } finally {
    fs.rmSync(stageRoot, { recursive: true, force: true });
  }
}

export function restoreBackup(options = {}) {
  const backupRoot = path.resolve(
    options.backupRoot || process.env.SOILY_BACKUP_DIR || path.resolve(process.cwd(), "backups")
  );
  const targetDataDir = path.resolve(
    options.targetDataDir || process.env.SOILY_DATA_DIR || path.resolve(process.cwd(), ".soily-data")
  );
  const encryptionKey = (
    options.encryptionKey ??
    process.env.SOILY_BACKUP_ENCRYPTION_KEY ??
    ""
  ).trim();
  const verifyMedia = options.verifyMedia !== false;

  let sourceBackupDir = options.fromDir ? path.resolve(options.fromDir) : "";
  if (!sourceBackupDir) {
    if (!fs.existsSync(backupRoot)) {
      throw new Error(`Backup root does not exist: ${backupRoot}`);
    }
    const candidates = fs
      .readdirSync(backupRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name.startsWith("soily-backup-"))
      .map((d) => d.name)
      .sort()
      .reverse();
    if (candidates.length === 0) {
      throw new Error(`No soily-backup-* directories found in ${backupRoot}`);
    }
    sourceBackupDir = path.join(backupRoot, candidates[0]);
  }

  const manifestPath = path.join(sourceBackupDir, "manifest.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Missing manifest.json in ${sourceBackupDir}`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));

  const stageRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soily-restore-stage-"));
  const stageDataDir = path.join(stageRoot, "soily-data");

  try {
    if (manifest.encrypted) {
      const encPath = path.join(sourceBackupDir, "soily-data.enc");
      if (!fs.existsSync(encPath)) {
        throw new Error(`Missing encrypted archive soily-data.enc in ${sourceBackupDir}`);
      }
      const encBuf = fs.readFileSync(encPath);
      if (manifest.ciphertext_sha256 && sha256Buffer(encBuf) !== manifest.ciphertext_sha256) {
        throw new Error("Encrypted backup checksum mismatch; archive may be corrupted or tampered.");
      }
      unpackEncryptedArchive(encBuf, stageDataDir, encryptionKey);
    } else {
      const srcData = path.join(sourceBackupDir, "soily-data");
      if (!fs.existsSync(srcData)) {
        throw new Error(`Missing soily-data directory in ${sourceBackupDir}`);
      }
      fs.cpSync(srcData, stageDataDir, { recursive: true });
    }

    const stageSqliteFile = path.join(stageDataDir, "soily.db");
    const stageJsonFile = path.join(stageDataDir, "db.json");
    let counts = null;
    let mediaReferenced = 0;
    let mediaVerified = 0;
    const missingMedia = [];

    if (fs.existsSync(stageSqliteFile)) {
      if (manifest.db_sha256 && sha256File(stageSqliteFile) !== manifest.db_sha256) {
        throw new Error("Restored soily.db SHA-256 checksum mismatch.");
      }
      const db = new DatabaseSync(stageSqliteFile, { readOnly: true });
      try {
        const integrity = db.prepare("PRAGMA integrity_check").get();
        if (!integrity || integrity.integrity_check !== "ok") {
          throw new Error("Backup soily.db failed SQLite integrity_check.");
        }
        const countOf = (table) =>
          Number(db.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get().cnt || 0);
        counts = {
          users: countOf("users"),
          farmers: countOf("farmers"),
          plots: countOf("plots"),
          harvest_records: countOf("harvest_records"),
          organizations: countOf("organizations"),
          consent_grants: countOf("consent_grants"),
          consent_audit_logs: countOf("consent_audit_logs"),
        };

        const mediaRows = db
          .prepare(
            "SELECT storage_path FROM plot_media WHERE storage_path IS NOT NULL AND storage_path != ''"
          )
          .all();
        const mediaStageRoot = path.resolve(stageDataDir, "private-media");
        for (const row of mediaRows) {
          const rawPath = String(row.storage_path || "");
          if (!rawPath || rawPath.startsWith("demo/")) continue;
          mediaReferenced += 1;
          try {
            const safeRel = validateSafeRelPath(rawPath);
            const resolved = path.resolve(mediaStageRoot, safeRel);
            if (resolved.startsWith(mediaStageRoot + path.sep) && fs.existsSync(resolved)) {
              mediaVerified += 1;
            } else {
              missingMedia.push(rawPath);
            }
          } catch {
            missingMedia.push(rawPath);
          }
        }
      } finally {
        db.close();
      }

      if (verifyMedia && missingMedia.length > 0) {
        throw new Error(
          `Private media files missing from backup (${missingMedia.length}): ${missingMedia.slice(0, 5).join(", ")}`
        );
      }
    } else if (fs.existsSync(stageJsonFile)) {
      const db = JSON.parse(fs.readFileSync(stageJsonFile, "utf-8"));
      if (!Array.isArray(db.users) || !Array.isArray(db.plots) || !Array.isArray(db.farmers)) {
        throw new Error("Backup db.json failed schema integrity check.");
      }
      counts = {
        users: db.users.length,
        farmers: db.farmers.length,
        plots: db.plots.length,
        harvest_records: Array.isArray(db.harvest_records) ? db.harvest_records.length : 0,
        organizations: Array.isArray(db.organizations) ? db.organizations.length : 0,
        consent_grants: Array.isArray(db.consent_grants) ? db.consent_grants.length : 0,
        consent_audit_logs: Array.isArray(db.consent_audit_logs) ? db.consent_audit_logs.length : 0,
      };
    } else {
      throw new Error(`Missing soily.db inside restored archive from ${sourceBackupDir}`);
    }

    fs.mkdirSync(targetDataDir, { recursive: true });
    // Remove any stale SQLite WAL/SHM/journal sidecar files before copying restored snapshot
    // so old frames on disk cannot replay onto the newly restored soily.db.
    for (const sidecar of ["soily.db-wal", "soily.db-shm", "soily.db-journal"]) {
      const sidecarPath = path.join(targetDataDir, sidecar);
      if (fs.existsSync(sidecarPath)) {
        fs.rmSync(sidecarPath, { force: true });
      }
    }
    fs.cpSync(stageDataDir, targetDataDir, { recursive: true, force: true });
    setRestrictivePermissions(targetDataDir);

    return {
      event: "backup.restored",
      sourceBackupDir,
      targetDataDir,
      backupCreatedAt: manifest.created_at,
      encrypted: Boolean(manifest.encrypted),
      mediaReferenced,
      mediaVerified,
      missingMediaCount: missingMedia.length,
      counts,
    };
  } finally {
    fs.rmSync(stageRoot, { recursive: true, force: true });
  }
}
