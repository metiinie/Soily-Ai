import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { closeAllSqliteConnectionsForTest, getRepository } from "../../src/data";
import { findLocalUserByEmail } from "../../src/data/sqlite-repo";
import { DEMO_COOP_ORG_ID, SEED_PLOTS } from "../../src/data/seed-data";
import {
  buildFarmerReportCsv,
  buildFarmerReportPdf,
  buildOrgReportCsv,
  buildOrgReportPdf,
} from "../../src/reports/season-report";
import { summarizePlotHarvests } from "../../src/analytics/harvest-analytics";
import { computeOrgDashboard } from "../../src/analytics/org-analytics";
import {
  buildFarmerProductionRecordPdf,
  buildVerifiedProductionRecord,
} from "../../src/sharing/production-record";
import { handleApiRequest } from "../../src/router";

describe("P0 Remediation Regression Suite: Atomicity, Concurrency, Consent Metadata & Agronomy Safety", () => {
  const origEnv = { ...process.env };
  const tempDirs: string[] = [];

  afterEach(async () => {
    closeAllSqliteConnectionsForTest();
    process.env = { ...origEnv };
    for (const d of tempDirs.splice(0)) {
      await fs.rm(d, { recursive: true, force: true });
    }
  });

  it("rolls back farmer, plot, media, and idempotency atomically if plot_media fails mid-transaction", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-atomic-"));
    tempDirs.push(tmpDir);
    process.env.SOILY_DATA_DIR = tmpDir;

    const repo = getRepository();
    const farmerUser = await findLocalUserByEmail("farmer@soily.demo");
    expect(farmerUser).toBeTruthy();
    const dbFile = path.join(tmpDir, "soily.db");

    // Inject a trigger to simulate a mid-transaction failure when inserting plot_media
    const rawDb = new DatabaseSync(dbFile);
    rawDb.exec(
      `CREATE TRIGGER fail_media_insert BEFORE INSERT ON plot_media
       BEGIN
         SELECT RAISE(ABORT, 'Simulated plot_media disk/constraint failure');
       END;`
    );
    rawDb.close();
    closeAllSqliteConnectionsForTest();

    await expect(
      repo.createPlotAtomic(farmerUser!.id, {
        idempotency_key: "atomic-rollback-001",
        new_farmer: {
          name: "Rollback Farmer",
          village_or_woreda: "Lume",
          consent_at: new Date().toISOString(),
          consent_version: "pilot-v1",
          consent_purpose: "plot_advisory_and_record_keeping",
          consent_actor: "farmer@soily.demo",
        },
        name: "Rollback Plot",
        geometry: { type: "Point", coordinates: [39.0, 8.6] },
        area_ha: 0.5,
        last_crop: "tef",
        inputs_used: "",
        problems: "",
        photo_storage_path: `${farmerUser!.id}/fail-photo.jpg`,
      })
    ).rejects.toThrow(/Simulated plot_media/);

    // Verify ZERO partial/orphan rows remain in farmers, plots, or idempotency_keys
    const checkDb = new DatabaseSync(dbFile, { readOnly: true });
    try {
      const fCnt = checkDb
        .prepare("SELECT COUNT(*) AS cnt FROM farmers WHERE name = 'Rollback Farmer'")
        .get() as { cnt: number };
      const pCnt = checkDb
        .prepare("SELECT COUNT(*) AS cnt FROM plots WHERE name = 'Rollback Plot'")
        .get() as { cnt: number };
      const kCnt = checkDb
        .prepare("SELECT COUNT(*) AS cnt FROM idempotency_keys WHERE key = 'atomic-rollback-001'")
        .get() as { cnt: number };
      expect(fCnt.cnt).toBe(0);
      expect(pCnt.cnt).toBe(0);
      expect(kCnt.cnt).toBe(0);
    } finally {
      checkDb.close();
    }
  });

  it("deduplicates concurrent identical plot, harvest, and media uploads with client_draft_id", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-conc-"));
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

    // 1. Concurrent media upload retries with same x-idempotency-key
    const makeMediaReq = () => {
      const form = new FormData();
      form.append("file", new File([Buffer.from("soil-img-bytes")], "soil.jpg", { type: "image/jpeg" }));
      return handleApiRequest(
        new Request("http://127.0.0.1:4000/api/media/upload", {
          method: "POST",
          headers: { cookie, "x-idempotency-key": "media:conc-001" },
          body: form,
        })
      );
    };
    const up1 = await makeMediaReq();
    const up2 = await makeMediaReq();
    const up1Json = (await up1.json()) as { storage_path: string; deduplicated: boolean };
    const up2Json = (await up2.json()) as { storage_path: string; deduplicated: boolean };
    expect(up1.status).toBe(201);
    expect(up2.status).toBe(200);
    expect(up2Json.deduplicated).toBe(true);
    expect(up2Json.storage_path).toBe(up1Json.storage_path);

    // 2. Concurrent POST /api/plots with same client_draft_id
    const plotPayload = {
      client_draft_id: "conc-plot-draft-999",
      new_farmer: {
        name: "Concurrent Farmer",
        village_or_woreda: "Ada'a",
        consent: true,
        org_id: DEMO_COOP_ORG_ID,
        org_consent: true,
      },
      name: "Concurrent Tef Plot",
      geometry: { type: "Point", coordinates: [38.98, 8.75] },
      area_ha: 0.75,
      last_crop: "Chickpea",
      photo_storage_path: up1Json.storage_path,
    };

    const plotResponses = await Promise.all(
      Array.from({ length: 6 }, () =>
        handleApiRequest(
          new Request("http://127.0.0.1:4000/api/plots", {
            method: "POST",
            headers: { "Content-Type": "application/json", cookie },
            body: JSON.stringify(plotPayload),
          })
        )
      )
    );
    const plotBodies = await Promise.all(
      plotResponses.map((r) => r.json() as Promise<{ plot: { id: string }; deduplicated?: boolean }>)
    );
    const uniquePlotIds = new Set(plotBodies.map((b) => b.plot.id));
    expect(uniquePlotIds.size).toBe(1);
    expect(plotResponses.filter((r) => r.status === 201)).toHaveLength(1);
    expect(plotResponses.filter((r) => r.status === 200)).toHaveLength(5);

    const createdPlotId = Array.from(uniquePlotIds)[0];

    // 3. Concurrent POST /api/plots/:id/harvest with same client_draft_id
    const harvestPayload = {
      client_draft_id: "conc-harvest-draft-999",
      season: "Meher",
      year: 2026,
      crop: "tef",
      yield_quintal: 12.5,
      total_cost_etb: 4500,
      price_etb_per_quintal: 5600,
    };
    const harvResponses = await Promise.all(
      Array.from({ length: 5 }, () =>
        handleApiRequest(
          new Request(`http://127.0.0.1:4000/api/plots/${createdPlotId}/harvest`, {
            method: "POST",
            headers: { "Content-Type": "application/json", cookie },
            body: JSON.stringify(harvestPayload),
          })
        )
      )
    );
    const harvBodies = await Promise.all(
      harvResponses.map((r) => r.json() as Promise<{ harvest: { id: string } }>)
    );
    expect(new Set(harvBodies.map((b) => b.harvest.id)).size).toBe(1);
    expect(harvResponses.filter((r) => r.status === 201)).toHaveLength(1);
    expect(harvResponses.filter((r) => r.status === 200)).toHaveLength(4);
  });

  it("persists consent version, purpose, timestamp, and actor on farmer, org, and share-grant consent records", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-consent-meta-"));
    tempDirs.push(tmpDir);
    process.env.SOILY_DATA_DIR = tmpDir;

    const loginRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "agent@soily.demo", password: "demo-password" }),
      })
    );
    const cookie = (loginRes.headers.get("set-cookie") || "").split(";")[0];

    const res = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/plots", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          new_farmer: {
            name: "Consent Meta Farmer",
            village_or_woreda: "Bako",
            consent: true,
            consent_version: "pilot-consent-v2",
            consent_purpose: "meher_usability_trial",
            org_id: DEMO_COOP_ORG_ID,
            org_consent: true,
            org_consent_version: "org-v2",
            org_consent_purpose: "coop_agg_reporting",
          },
          name: "Consent Meta Plot",
          geometry: { type: "Point", coordinates: [37.05, 9.12] },
          area_ha: 1.0,
          last_crop: "tef",
        }),
      })
    );
    expect(res.status).toBe(201);
    const { plot } = (await res.json()) as { plot: { farmer_id: string } };

    const farmersRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/farmers", { headers: { cookie } })
    );
    const { farmers } = (await farmersRes.json()) as {
      farmers: Array<{
        id: string;
        consent_version: string;
        consent_purpose: string;
        consent_actor: string;
        org_consent_version: string | null;
        org_consent_purpose: string | null;
        org_consent_actor: string | null;
      }>;
    };
    const f = farmers.find((x) => x.id === plot.farmer_id);
    expect(f).toBeDefined();
    expect(f!.consent_version).toBe("pilot-consent-v2");
    expect(f!.consent_purpose).toBe("meher_usability_trial");
    expect(f!.consent_actor).toBe("agent@soily.demo");
    expect(f!.org_consent_version).toBe("org-v2");
    expect(f!.org_consent_purpose).toBe("coop_agg_reporting");
    expect(f!.org_consent_actor).toBe("agent@soily.demo");

    // Partner ConsentGrant also stores consent_version, consent_purpose, consent_actor
    const grantRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/consent-grants", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          farmer_id: plot.farmer_id,
          partner_email: "lender@soily.demo",
          partner_name: "Demo MFI",
          partner_kind: "lender",
          scopes: ["plots_boundaries"],
          duration_days: 14,
          consent_language: "en",
          consent_confirmed: true,
          consent_text: "I consent to share plot boundary",
          consent_version: "grant-v3",
          consent_purpose: "credit_verification",
        }),
      })
    );
    expect(grantRes.status).toBe(201);
    const { grant } = (await grantRes.json()) as {
      grant: { consent_version: string; consent_purpose: string; consent_actor: string };
    };
    expect(grant.consent_version).toBe("grant-v3");
    expect(grant.consent_purpose).toBe("credit_verification");
    expect(grant.consent_actor).toBe("agent@soily.demo");
  });

  it("withholds numeric yield & profit estimates when rules are unvalidated and stamps sample/not-validated warnings onto CSV/PDF exports", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-unval-yield-"));
    tempDirs.push(tmpDir);
    process.env.SOILY_DATA_DIR = tmpDir;

    const loginRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "farmer@soily.demo", password: "demo-password" }),
      })
    );
    const cookie = (loginRes.headers.get("set-cookie") || "").split(";")[0];

    const planRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${SEED_PLOTS[0].id}/plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ season: "Meher", year: 2026, language: "en" }),
      })
    );
    expect(planRes.status).toBe(201);
    const planBody = (await planRes.json()) as {
      plan: {
        validated: boolean;
        yield_estimate: unknown;
        profit_estimate: unknown;
      };
      prediction: unknown;
      yield_withheld_reason: string | null;
    };
    expect(planBody.plan.validated).toBe(false);
    expect(planBody.plan.yield_estimate).toBeNull();
    expect(planBody.plan.profit_estimate).toBeNull();
    expect(planBody.prediction).toBeNull();
    expect(planBody.yield_withheld_reason).toBe("rules_unvalidated_sample_mode");

    // Verify all CSV & PDF report generators include explicit sample/not-validated notice
    const repo = getRepository();
    const adminUser = await findLocalUserByEmail("admin@soily.demo");
    const farmerUser = await findLocalUserByEmail("farmer@soily.demo");
    const orgs = await repo.listOrganizations(adminUser!.id);
    const farmerList = await repo.listFarmers(farmerUser!.id);
    const plots = await repo.listPlots(farmerUser!.id);
    const harvests = await repo.listHarvests(farmerUser!.id, plots[0].id);

    const dash = computeOrgDashboard({
      organization: orgs[0],
      myRole: "admin",
      plots,
      harvests,
      season: "Meher",
      year: 2026,
    });
    const orgCsv = buildOrgReportCsv(dash);
    expect(orgCsv).toContain("SAMPLE_NOT_VALIDATED");
    expect(orgCsv).toContain("NOT OFFICIAL AGRONOMIC ADVICE");

    const orgPdf = buildOrgReportPdf(dash).toString("latin1");
    expect(orgPdf).toContain("NOT OFFICIAL AGRONOMIC ADVICE");

    const farmerSummary = summarizePlotHarvests(plots[0], harvests);
    expect(farmerSummary).toBeDefined();
    const farmerCsv = buildFarmerReportCsv(farmerList[0], plots, []);
    expect(farmerCsv).toContain("SAMPLE_NOT_VALIDATED");
    const farmerPdf = buildFarmerReportPdf(farmerList[0], plots, []).toString("latin1");
    expect(farmerPdf).toContain("NOT OFFICIAL AGRONOMIC ADVICE");

    const verifiedRec = buildVerifiedProductionRecord({
      farmer: farmerList[0],
      plots,
      harvests,
      activities: [],
      scopes: ["plots_boundaries"],
    });
    const prodPdf = buildFarmerProductionRecordPdf(verifiedRec).toString("latin1");
    expect(prodPdf).toContain("Sample/unvalidated rules");
    expect(prodPdf).toContain("NOT official agronomic advice");
  });
});
