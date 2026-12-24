import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { closeAllSqliteConnectionsForTest, getRepository } from "../../src/data";
import { getModelSwitchMode, setModelSwitchMode } from "../../src/learning/model-registry";
import { checkAndConsumeQuota, getUsageCapsStatus } from "../../src/limits/usage-caps";
import { handleApiRequest } from "../../src/router";

describe("Local SQLite database persistence, legacy migration, and org linkage", () => {
  const origEnv = { ...process.env };
  const tempDirs: string[] = [];

  afterEach(async () => {
    closeAllSqliteConnectionsForTest();
    process.env = { ...origEnv };
    for (const d of tempDirs.splice(0)) {
      await fs.rm(d, { recursive: true, force: true });
    }
  });

  it("persists records in local SQLite (soily.db) across connection reloads and cascades farmer deletion", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-sqlite-"));
    tempDirs.push(tmpDir);
    process.env.SOILY_DATA_DIR = tmpDir;

    const loginRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "agent@soily.demo", password: "demo-password" }),
      })
    );
    expect(loginRes.status).toBe(200);
    const cookie = (loginRes.headers.get("set-cookie") || "").split(";")[0];

    const createRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/plots", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          new_farmer: { name: "SQLite Farmer", village_or_woreda: "Ada'a", consent: true },
          name: "SQLite Persist Plot",
          geometry: { type: "Point", coordinates: [38.98, 8.75] },
          area_ha: 0.6,
          last_crop: "tef",
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const { plot } = (await createRes.json()) as { plot: { id: string; farmer_id: string } };

    // Verify soily.db exists on disk (and db.json is NOT used)
    const files = await fs.readdir(tmpDir);
    expect(files).toContain("soily.db");
    expect(files).not.toContain("db.json");

    // Close and reopen SQLite connection -> plot is still present
    closeAllSqliteConnectionsForTest();
    const reopened = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plot.id}`, { headers: { cookie } })
    );
    expect(reopened.status).toBe(200);

    // Deleting farmer cascades to plot
    const delRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/farmers/${plot.farmer_id}`, {
        method: "DELETE",
        headers: { cookie },
      })
    );
    expect(delRes.status).toBe(200);
    const afterDel = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plot.id}`, { headers: { cookie } })
    );
    expect(afterDel.status).toBe(404);
  });

  it("migrates legacy db.json automatically into soily.db on first boot", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-sqlite-migrate-"));
    tempDirs.push(tmpDir);
    process.env.SOILY_DATA_DIR = tmpDir;

    await fs.writeFile(
      path.join(tmpDir, "db.json"),
      JSON.stringify({
        users: [
          {
            id: "u-legacy-1",
            email: "legacy@soily.local",
            passwordHash:
              "5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8", // "password"
            role: "farmer",
            language: "en",
            full_name: "Legacy Farmer",
          },
        ],
        farmers: [
          {
            id: "f-legacy-1",
            owner_id: "u-legacy-1",
            name: "Legacy Farmer",
            village_or_woreda: "Lume",
            consent_at: "2026-01-01T00:00:00.000Z",
            created_at: "2026-01-01T00:00:00.000Z",
          },
        ],
        plots: [
          {
            id: "p-legacy-1",
            owner_id: "u-legacy-1",
            farmer_id: "f-legacy-1",
            name: "Legacy Plot",
            geometry: { type: "Point", coordinates: [39.0, 8.6] },
            area_ha: 0.4,
            last_crop: "wheat",
            inputs_used: "",
            problems: "",
            created_at: "2026-01-01T00:00:00.000Z",
          },
        ],
        plot_media: [],
        soil_snapshots: [],
        season_plans: [],
        messages: [],
        harvest_records: [],
      }),
      "utf-8"
    );

    const loginRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "legacy@soily.local", password: "password" }),
      })
    );
    expect(loginRes.status).toBe(200);

    const repo = getRepository();
    const plots = await repo.listPlots("u-legacy-1");
    expect(plots).toHaveLength(1);
    expect(plots[0].name).toBe("Legacy Plot");
  });

  it("persists model switch mode and daily usage quotas across restarts, enforces idempotent plot/harvest creation, and runs null-org audit", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-sqlite-ops-"));
    tempDirs.push(tmpDir);
    process.env.SOILY_DATA_DIR = tmpDir;
    process.env.MAX_LLM_CALLS_PER_USER_DAY = "2";

    setModelSwitchMode("baseline");
    expect(checkAndConsumeQuota("llm", "u-quota-1").allowed).toBe(true);

    // Simulate server restart by closing SQLite handle
    closeAllSqliteConnectionsForTest();

    expect(getModelSwitchMode()).toBe("baseline");
    expect(getUsageCapsStatus().usage.llmGlobalToday).toBe(1);
    expect(checkAndConsumeQuota("llm", "u-quota-1").allowed).toBe(true);
    // 3rd call exceeds user cap of 2 even after restart
    expect(checkAndConsumeQuota("llm", "u-quota-1").allowed).toBe(false);

    // Idempotent plot & harvest creation via client_draft_id
    const loginRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "agent@soily.demo", password: "demo-password" }),
      })
    );
    const cookie = (loginRes.headers.get("set-cookie") || "").split(";")[0];

    const draftPlotPayload = {
      client_draft_id: "offline-plot-draft-001",
      new_farmer: { name: "Idempotent Farmer", village_or_woreda: "Lume", consent: true },
      name: "Idempotent Plot",
      geometry: { type: "Point", coordinates: [39.0, 8.6] },
      area_ha: 0.5,
      last_crop: "tef",
    };
    const p1 = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/plots", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify(draftPlotPayload),
      })
    );
    expect(p1.status).toBe(201);
    const { plot: plot1 } = (await p1.json()) as { plot: { id: string } };

    const p2 = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/plots", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify(draftPlotPayload),
      })
    );
    expect(p2.status).toBe(200);
    const { plot: plot2, deduplicated } = (await p2.json()) as {
      plot: { id: string };
      deduplicated: boolean;
    };
    expect(deduplicated).toBe(true);
    expect(plot2.id).toBe(plot1.id);

    const hPayload = {
      client_draft_id: "offline-harvest-draft-001",
      season: "Meher",
      year: 2026,
      crop: "tef",
      yield_quintal: 11,
      total_cost_etb: 4000,
      price_etb_per_quintal: 5500,
    };
    const h1 = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plot1.id}/harvest`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify(hPayload),
      })
    );
    expect(h1.status).toBe(201);
    const h2 = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plot1.id}/harvest`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify(hPayload),
      })
    );
    expect(h2.status).toBe(200);
    expect(((await h2.json()) as { deduplicated: boolean }).deduplicated).toBe(true);

    const audit = await getRepository().auditNullOrgPlots();
    expect(audit.null_org_plots).toBeGreaterThanOrEqual(1);
    expect(audit.unconsented_farmer_plots).toBe(0);
  });
});
