import { execFileSync, spawn } from "child_process";
import fs from "fs";
import net from "net";
import os from "os";
import path from "path";
import { expect, test } from "@playwright/test";

test("Phases 2-7 E2E: Role-adaptive plot tabs, Learning, Consent Center grant/revoke, Lender portal & Ops on 360px", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByTestId("demo-farmer-btn").click();
  await page.waitForURL("/");

  await expect(page.getByTestId("season-plan-card")).toBeVisible();
  await expect(page.getByTestId("plan-yield-withheld")).toBeVisible();
  await expect(page.getByTestId("plan-profit-withheld")).toBeVisible();
  await expect(page.getByTestId("plan-sample-warning")).toBeVisible();

  await page.getByTestId("artifact-tab-soil").click();
  await expect(page.getByTestId("soil-calibration-card")).toBeVisible();
  await page.getByTestId("cal-ph-input").fill("6.5");
  await page.getByTestId("cal-submit-btn").click();
  await expect(page.getByTestId("calibration-list")).toContainText("6.5");

  await page.goto("/learning");
  await expect(page.getByTestId("eval-crop-tef")).toBeVisible();
  await page.getByTestId("switch-baseline-btn").click();
  await page.getByTestId("switch-auto-btn").click();

  await page.goto("/consent");
  await page.getByTestId("grant-confirm-checkbox").check();
  await expect(page.getByTestId("grant-submit-btn")).toBeEnabled();
  await page.getByTestId("grant-submit-btn").click();

  const shareLink = page.locator('[data-testid^="share-link-"]').first();
  await expect(shareLink).toBeVisible();
  const shareHref = await shareLink.getAttribute("href");
  expect(shareHref).toBeTruthy();

  await page.goto(shareHref!);
  await expect(page.getByTestId("share-verified-card")).toBeVisible();

  await page.goto("/consent");
  await page.locator('[data-testid^="revoke-grant-"]').first().click();
  await expect(page.getByTestId("consent-audit-log-card")).toContainText("revoke");

  await page.goto(shareHref!);
  await expect(page.getByTestId("share-error-card")).toBeVisible();

  await page.goto("/ops");
  await expect(
    page.getByRole("main").getByRole("heading", { name: "Operations & Reliability" })
  ).toBeVisible();
  await page.goto("/admin/spend");
  await expect(page.getByTestId("admin-spend-cards")).toBeVisible();

  await page.goto("/login");
  await page.getByTestId("demo-lender-btn").click();
  await page.waitForURL("/partner");
  await expect(page.getByTestId("partner-empty-state")).toBeVisible();
});

const SAMPLE_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

test("Offline IndexedDB draft queue -> photo consent -> 504 client_draft_id reuse -> partial retry -> withdrawal & DA org on 360px", async ({
  page,
  context,
}) => {
  await page.goto("/login");
  await page.getByTestId("demo-farmer-btn").click();
  await page.waitForURL("/");

  await page.goto("/plots/new");
  await page.getByTestId("farmer-mode-new").click();
  await page.getByTestId("farmer-name-input").fill("Offline E2E Farmer");
  await page.getByTestId("village-input").fill("Ada'a");
  // Explicit consent required: clicking Next without consent blocks progression & shows error
  const nextBtn = page.getByRole("button", { name: "Next" });
  await nextBtn.click();
  await expect(page.getByText("Please check consent to continue.")).toBeVisible();
  await page.getByTestId("consent-checkbox").check();
  await nextBtn.click();

  await page.getByTestId("plot-name-input").fill("Offline Synced Tef Plot");
  await nextBtn.click();
  // Attach soil photo without checking offline-photo-consent-checkbox
  await page.getByTestId("soil-photo-input").setInputFiles({
    name: "soil.png",
    mimeType: "image/png",
    buffer: Buffer.from(SAMPLE_PNG_BASE64, "base64"),
  });
  await expect(page.getByTestId("offline-photo-consent-checkbox")).not.toBeChecked();
  await page.getByTestId("last-crop-input").fill("Chickpea");

  // Go offline before submitting -> saves locally in IndexedDB (never localStorage)
  await context.setOffline(true);
  await page.getByTestId("submit-plot-btn").click();
  await expect(page.getByText(/saved offline/i)).toBeVisible();

  const legacyLs = await page.evaluate(() => window.localStorage.getItem("soily_offline_drafts_v1"));
  expect(legacyLs).toBeNull();

  // Simulate transient 504 gateway failure on reconnect and verify identical client_draft_id is sent on retries
  const seenDraftIds: string[] = [];
  let failOnce = true;
  await page.route("**/api/plots", async (route) => {
    if (route.request().method() === "POST") {
      const payload = route.request().postDataJSON() as { client_draft_id?: string };
      if (payload?.client_draft_id) seenDraftIds.push(payload.client_draft_id);
      if (failOnce) {
        failOnce = false;
        await route.fulfill({
          status: 504,
          contentType: "application/json",
          body: JSON.stringify({ error: "Simulated gateway timeout" }),
        });
        return;
      }
    }
    await route.continue();
  });

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => seenDraftIds.length, { timeout: 10_000 }).toBe(1);
  await page.getByTestId("sync-details-toggle").click();
  await expect(page.getByTestId("draft-last-error")).toContainText("Simulated gateway timeout", {
    timeout: 10_000,
  });

  await page.goto("/");
  await expect(page.getByTestId("season-plan-card")).toBeVisible();
  await page.getByTestId("sync-details-toggle").click();
  await expect(page.getByTestId("sync-drafts-popover")).toBeVisible();
  await expect(page.getByTestId("sync-drafts-popover")).toContainText("Soil photo omitted");
  await expect(page.getByTestId("draft-last-error")).toContainText("Simulated gateway timeout");
  await expect(page.getByTestId("draft-retry-btn")).toBeEnabled();

  // Retry succeeds cleanly via same client_draft_id without duplicates
  await page.getByTestId("draft-retry-btn").click();
  await expect(page.getByTestId("sync-status-bar")).toBeHidden({ timeout: 10_000 });
  await page.unroute("**/api/plots");
  expect(seenDraftIds.length).toBe(2);
  expect(seenDraftIds[0]).toBe(seenDraftIds[1]);

  // Reload and confirm single persisted plot survives full reload
  await page.reload();
  await page.getByTestId("sidebar-toggle-btn").click();
  await expect(page.locator("aside").getByText("Offline Synced Tef Plot")).toHaveCount(1, {
    timeout: 10_000,
  });

  // Consent withdrawal removes the newly created farmer cleanly
  await page.goto("/privacy");
  page.once("dialog", (d) => d.accept());
  const withdrawBtn = page
    .locator("div.flex.items-center.justify-between", { hasText: "Offline E2E Farmer" })
    .locator('[data-testid^="withdraw-farmer-"]');
  await expect(withdrawBtn).toBeVisible();
  await withdrawBtn.click();
  await expect(page.getByText("Deleted records for Offline E2E Farmer.")).toBeVisible();

  // DA login & organization selection with org consent unchecked by default
  await page.goto("/login");
  await page.getByTestId("demo-agent-btn").click();
  await page.waitForURL("/");
  await page.goto("/plots/new");
  await page.getByTestId("farmer-mode-new").click();
  const orgSelect = page.getByTestId("org-select");
  await expect(orgSelect).toBeVisible();
  await orgSelect.selectOption({ index: 1 });
  const orgConsent = page.getByTestId("org-consent-checkbox");
  await expect(orgConsent).toBeVisible();
  await expect(orgConsent).not.toBeChecked();
});

test("IndexedDB per-item progress flush on mid-queue failure & explicit storage error surfacing on 360px", async ({
  page,
  context,
}) => {
  await page.goto("/login");
  await page.getByTestId("demo-farmer-btn").click();
  await page.waitForURL("/");

  // 1. Create two offline plot drafts cleanly via UI
  for (const plotTitle of ["Queue Plot One", "Queue Plot Two"]) {
    await page.goto("/plots/new");
    await page.getByTestId("farmer-mode-new").click();
    await page.getByTestId("farmer-name-input").fill(`Queue Farmer ${plotTitle}`);
    await page.getByTestId("village-input").fill("Lume");
    await page.getByTestId("consent-checkbox").check();
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByTestId("plot-name-input").fill(plotTitle);
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByTestId("last-crop-input").fill("Tef");
    await context.setOffline(true);
    await page.getByTestId("submit-plot-btn").click();
    await expect(page.getByText(/saved offline/i)).toBeVisible();
    await context.setOffline(false);
  }

  // 2. Fail only Queue Plot Two on sync -> Queue Plot One must already be deleted from IndexedDB before reload
  await page.route("**/api/plots", async (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON() as { name?: string };
      if (body?.name === "Queue Plot Two") {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ error: "Simulated mid-queue failure on Plot Two" }),
        });
        return;
      }
    }
    await route.continue();
  });

  await page.goto("/");
  await expect(page.getByTestId("season-plan-card")).toBeVisible();
  await page.getByTestId("sync-details-toggle").click();
  await expect(page.getByTestId("draft-last-error")).toContainText(
    "Simulated mid-queue failure on Plot Two",
    { timeout: 10_000 }
  );

  // Reload page: Queue Plot One stayed deleted (per-item flush), only Queue Plot Two remains in IndexedDB
  await page.reload();
  await expect(page.getByTestId("season-plan-card")).toBeVisible();
  await page.getByTestId("sync-details-toggle").click();
  await expect(page.getByTestId("sync-drafts-popover")).toContainText("Queue Plot Two");
  await expect(page.getByTestId("sync-drafts-popover")).not.toContainText("Queue Plot One");
  await expect(page.getByTestId("draft-retry-btn")).toBeEnabled();

  // 2b. Cross-tab lock guard: while a second tab holds soily_offline_sync_lock, retry in tab 1 must not send POST /api/plots
  await page.unroute("**/api/plots");
  let postsWhileLocked = 0;
  await page.route("**/api/plots", async (route) => {
    if (route.request().method() === "POST") postsWhileLocked += 1;
    await route.continue();
  });

  // Open same-origin static asset so tab2 shares Web Locks without auto-running AppContext syncNow
  const tab2 = await context.newPage();
  await tab2.goto("/manifest.json");
  await tab2.evaluate(
    () =>
      new Promise<void>((lockAcquired) => {
        const win = window as unknown as { __releaseLock?: () => void };
        void navigator.locks.request("soily_offline_sync_lock", () => {
          return new Promise<void>((releaseLock) => {
            win.__releaseLock = releaseLock;
            lockAcquired();
          });
        });
      })
  );

  await page.getByTestId("draft-retry-btn").click();
  await page.waitForTimeout(300);
  expect(postsWhileLocked).toBe(0);

  await tab2.evaluate(() => {
    const win = window as unknown as { __releaseLock?: () => void };
    win.__releaseLock?.();
  });
  await tab2.close();
  await page.unroute("**/api/plots");

  await page.getByTestId("draft-retry-btn").click();
  await expect(page.getByTestId("sync-status-bar")).toBeHidden({ timeout: 10_000 });
});

test("Offline HarvestModal 504 client_draft_id reuse & explicit IndexedDB storage failure surfacing on 360px", async ({
  page,
  context,
}) => {
  await page.goto("/login");
  await page.getByTestId("demo-farmer-btn").click();
  await page.waitForURL("/");

  // 1. Offline HarvestModal 504 gateway retry reuses identical client_draft_id
  await page.getByTestId("floating-ask-soilly-btn").click();
  await page.getByTestId("composer-plus-btn").click();
  await page.getByTestId("composer-action-harvest").click();
  await page.getByTestId("harvest-yield-input").fill("9.5");
  await page.getByTestId("harvest-cost-input").fill("3200");
  await page.getByTestId("harvest-price-input").fill("4800");

  const harvestDraftIds: string[] = [];
  let failHarvestOnce = true;
  await page.route("**/api/plots/*/harvest", async (route) => {
    if (route.request().method() === "POST") {
      const payload = route.request().postDataJSON() as { client_draft_id?: string };
      if (payload?.client_draft_id) harvestDraftIds.push(payload.client_draft_id);
      if (failHarvestOnce) {
        failHarvestOnce = false;
        await route.fulfill({
          status: 504,
          contentType: "application/json",
          body: JSON.stringify({ error: "Simulated harvest 504 timeout" }),
        });
        return;
      }
    }
    await route.continue();
  });

  await page.getByTestId("save-harvest-btn").click();
  await expect(page.getByTestId("harvest-offline-saved")).toBeVisible();
  await page.goto("/");
  await expect(page.getByTestId("season-plan-card")).toBeVisible();
  await page.getByTestId("sync-details-toggle").click();
  await expect(page.getByTestId("draft-last-error")).toContainText("Gateway timeout/error (504)");
  await page.getByTestId("draft-retry-btn").click();
  await expect.poll(() => harvestDraftIds.length, { timeout: 10_000 }).toBe(2);
  await expect(page.getByTestId("sync-status-bar")).toBeHidden({ timeout: 10_000 });
  await page.unroute("**/api/plots/*/harvest");
  expect(harvestDraftIds[0]).toBe(harvestDraftIds[1]);

  // 3. Storage error surfacing: if IndexedDB rejects on offline submit, UI must surface explicit error (not savedOffline)
  await page.goto("/plots/new");
  await page.getByTestId("farmer-mode-new").click();
  await page.getByTestId("farmer-name-input").fill("Storage Quota Farmer");
  await page.getByTestId("village-input").fill("Bako");
  await page.getByTestId("consent-checkbox").check();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByTestId("plot-name-input").fill("Storage Fail Plot");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByTestId("last-crop-input").fill("Wheat");

  await page.evaluate(() => {
    const win = window as unknown as { __origIdbOpen?: typeof IDBFactory.prototype.open };
    win.__origIdbOpen = IDBFactory.prototype.open;
    IDBFactory.prototype.open = () => {
      throw new Error("QuotaExceededError: disk full");
    };
  });
  await context.setOffline(true);
  await page.getByTestId("submit-plot-btn").click();
  await expect(page.getByText(/Offline storage failed/i).first()).toBeVisible();
  await expect(page.getByText(/saved offline/i)).toHaveCount(0);
  await context.setOffline(false);
  await page.evaluate(() => {
    const win = window as unknown as { __origIdbOpen?: typeof IDBFactory.prototype.open };
    if (win.__origIdbOpen) IDBFactory.prototype.open = win.__origIdbOpen;
  });
});

test("Cross-org denial (QA-02): Org B user cannot view or export Org A plots via UI or API", async ({
  browser,
}) => {
  const ctxA = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const ctxB = await browser.newContext({ viewport: { width: 360, height: 800 } });
  try {
    const pageA = await ctxA.newPage();
    await pageA.goto("/login");

    const signupA = await pageA.request.post("/api/auth/signup", {
      data: {
        email: `org-a-${Date.now()}@soily.test`,
        password: "strong-e2e-password",
        role: "agent",
        language: "en",
        full_name: "Org A E2E Lead",
      },
    });
    expect(signupA.status()).toBe(201);

    const orgARes = await pageA.request.post("/api/orgs", {
      data: { name: "Alpha E2E Union", org_type: "union", region_or_woreda: "Lume" },
    });
    expect(orgARes.status()).toBe(201);
    const { organization: orgA } = (await orgARes.json()) as { organization: { id: string } };

    const plotARes = await pageA.request.post("/api/plots", {
      data: {
        new_farmer: {
          name: "Alpha Secret Farmer",
          village_or_woreda: "Lume",
          consent: true,
          consent_version: "pilot-v1",
          consent_purpose: "plot_advisory_and_record_keeping",
          org_id: orgA.id,
          org_consent: true,
        },
        name: "Secret Alpha E2E Plot",
        geometry: { type: "Point", coordinates: [39.0, 8.6] },
        area_ha: 0.6,
        last_crop: "Tef",
        inputs_used: "Compost",
        problems: "",
      },
    });
    expect(plotARes.status()).toBe(201);
    const { plot: alphaPlot } = (await plotARes.json()) as { plot: { id: string } };

    await pageA.goto(`/plots/${alphaPlot.id}`);
    await expect(pageA.getByRole("heading", { name: "Secret Alpha E2E Plot" })).toBeVisible();

    const pageB = await ctxB.newPage();
    await pageB.goto("/login");
    const signupB = await pageB.request.post("/api/auth/signup", {
      data: {
        email: `org-b-${Date.now()}@soily.test`,
        password: "strong-e2e-password",
        role: "agent",
        language: "en",
        full_name: "Org B E2E Lead",
      },
    });
    expect(signupB.status()).toBe(201);

    const listBRes = await pageB.request.get("/api/plots");
    expect(listBRes.status()).toBe(200);
    const listBBody = (await listBRes.json()) as { plots: Array<{ id: string }> };
    expect(listBBody.plots.some((p) => p.id === alphaPlot.id)).toBe(false);

    const directBRes = await pageB.request.get(`/api/plots/${alphaPlot.id}`);
    expect([403, 404]).toContain(directBRes.status());

    const dashBRes = await pageB.request.get(`/api/orgs/${orgA.id}/dashboard`);
    expect([403, 404]).toContain(dashBRes.status());

    const reportBRes = await pageB.request.get(`/api/orgs/${orgA.id}/report.csv`);
    expect([403, 404]).toContain(reportBRes.status());

    await pageB.goto(`/plots/${alphaPlot.id}`);
    await expect(pageB.getByText("Secret Alpha E2E Plot")).toHaveCount(0);
  } finally {
    await ctxA.close();
    await ctxB.close();
  }
});

test("Session expiry while offline preserves IndexedDB draft until re-login and syncs once cleanly", async ({
  page,
  context,
}) => {
  const uniquePlotName = `Expired Session Plot ${Date.now()}`;
  await page.goto("/login");
  await page.getByTestId("demo-farmer-btn").click();
  await page.waitForURL("/");

  await page.goto("/plots/new");
  await page.getByTestId("farmer-mode-new").click();
  await page.getByTestId("farmer-name-input").fill("Session Expiry Farmer");
  await page.getByTestId("village-input").fill("Ada'a");
  await page.getByTestId("consent-checkbox").check();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByTestId("plot-name-input").fill(uniquePlotName);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByTestId("last-crop-input").fill("Wheat");

  await context.setOffline(true);
  await page.getByTestId("submit-plot-btn").click();
  await expect(page.getByText(/saved offline/i)).toBeVisible();

  // Simulate session cookie expiry before reconnecting
  await context.clearCookies();
  await context.setOffline(false);

  // Navigate to home while unauthenticated -> redirects to /login without losing IndexedDB draft
  await page.goto("/");
  await page.waitForURL(/\/login/);

  const preservedDraftNames = await page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const req = indexedDB.open("soily_offline_db_v1", 1);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction("drafts", "readonly");
          const getAll = tx.objectStore("drafts").getAll();
          getAll.onsuccess = () => {
            const rows = (getAll.result as Array<{ payload?: { name?: string } }>) || [];
            db.close();
            resolve(rows.map((r) => r.payload?.name || ""));
          };
          getAll.onerror = () => {
            db.close();
            resolve([]);
          };
        };
        req.onerror = () => resolve([]);
      })
  );
  expect(preservedDraftNames).toContain(uniquePlotName);

  // Re-login cleanly -> AppContext syncs pending draft once without duplicating
  await page.getByTestId("demo-farmer-btn").click();
  await page.waitForURL("/");
  await page.getByTestId("sidebar-toggle-btn").click();
  await expect(page.locator("aside").getByText(uniquePlotName)).toHaveCount(1, {
    timeout: 15_000,
  });
  await expect(page.getByTestId("sync-status-bar")).toBeHidden({ timeout: 10_000 });
});

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

test("Encrypted backup and restore drill reopens existing plot cleanly on isolated backend instance", async ({
  request,
}) => {
  const dataDir = process.env.E2E_DATA_DIR;
  test.skip(!dataDir, "Requires run-e2e.mjs managed E2E_DATA_DIR");

  const backendDir = path.resolve(process.cwd(), "..", "backend");
  const backupScript = path.join(backendDir, "scripts", "backup-db.mjs");
  const restoreScript = path.join(backendDir, "scripts", "restore-db.mjs");
  const serverEntry = path.join(backendDir, "dist", "server.js");

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "soily-e2e-restore-"));
  const backupDir = path.join(tmpRoot, "backups");
  const restoredDataDir = path.join(tmpRoot, "restored-data");
  const encKey = "e2e-backup-secret-123456";
  let restoredProc: ReturnType<typeof spawn> | null = null;

  try {
    const backupOut = execFileSync(process.execPath, [backupScript, "--require-encryption"], {
      cwd: backendDir,
      env: {
        ...process.env,
        SOILY_DATA_DIR: dataDir,
        SOILY_BACKUP_DIR: backupDir,
        SOILY_BACKUP_ENCRYPTION_KEY: encKey,
      },
      encoding: "utf-8",
    });
    const backupInfo = JSON.parse(backupOut.trim()) as {
      event: string;
      targetDir: string;
      encrypted: boolean;
    };
    expect(backupInfo.event).toBe("backup.created");
    expect(backupInfo.encrypted).toBe(true);

    const restoreOut = execFileSync(
      process.execPath,
      [restoreScript, "--from", backupInfo.targetDir, "--to", restoredDataDir],
      {
        cwd: backendDir,
        env: {
          ...process.env,
          SOILY_BACKUP_DIR: backupDir,
          SOILY_BACKUP_ENCRYPTION_KEY: encKey,
        },
        encoding: "utf-8",
      }
    );
    const restoreInfo = JSON.parse(restoreOut.trim()) as {
      event: string;
      encrypted: boolean;
      missingMediaCount: number;
      counts?: { plots?: number };
    };
    expect(restoreInfo.event).toBe("backup.restored");
    expect(restoreInfo.encrypted).toBe(true);
    expect(restoreInfo.missingMediaCount).toBe(0);
    expect((restoreInfo.counts?.plots ?? 0) > 0).toBe(true);

    const restoredPort = await getFreePort();
    const restoredUrl = `http://127.0.0.1:${restoredPort}`;
    let restoredLogs = "";
    restoredProc = spawn(process.execPath, [serverEntry], {
      cwd: backendDir,
      env: {
        ...process.env,
        PORT: String(restoredPort),
        SOILY_DATA_DIR: restoredDataDir,
        RATE_LIMIT_DISABLED: "true",
        SOIL_PROVIDER: "mock",
        SPEECH_PROVIDER: "mock",
        LLM_PROVIDER: "mock",
        VISION_PROVIDER: "mock",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    restoredProc.stdout?.on("data", (d) => {
      restoredLogs += d.toString();
    });
    restoredProc.stderr?.on("data", (d) => {
      restoredLogs += d.toString();
    });

    const deadline = Date.now() + 30_000;
    let healthy = false;
    while (Date.now() < deadline) {
      try {
        const h = await request.get(`${restoredUrl}/health`);
        if (h.ok()) {
          const hJson = (await h.json()) as Record<string, unknown>;
          expect(hJson.ok).toBe(true);
          expect(JSON.stringify(hJson)).not.toMatch(/farmer|secret|soily\.db/i);
          healthy = true;
          break;
        }
      } catch {
        // Retry until server listens
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    expect(healthy, `Restored server did not become healthy:\n${restoredLogs}`).toBe(true);

    const loginRes = await request.post(`${restoredUrl}/api/auth/login`, {
      data: { email: "farmer@soily.demo", password: "demo-password" },
    });
    expect(loginRes.status()).toBe(200);

    const plotsRes = await request.get(`${restoredUrl}/api/plots`);
    expect(plotsRes.status()).toBe(200);
    const plotsJson = (await plotsRes.json()) as { plots: Array<{ id: string; name: string }> };
    expect(plotsJson.plots.length).toBeGreaterThan(0);

    const reopenRes = await request.get(`${restoredUrl}/api/plots/${plotsJson.plots[0].id}`);
    expect(reopenRes.status()).toBe(200);
  } finally {
    if (restoredProc?.pid) {
      restoredProc.kill("SIGKILL");
    }
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
