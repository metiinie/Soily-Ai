import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEMO_COOP_ORG_ID } from "../../src/data/seed-data";
import { handleApiRequest } from "../../src/router";

describe("Phase 4 Organizations & Performance Analytics", () => {
  const origEnv = { ...process.env };
  let tmpDataDir = "";

  beforeAll(async () => {
    tmpDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-orgs-"));
    process.env.SOILY_DATA_DIR = tmpDataDir;
  });

  afterAll(async () => {
    process.env = { ...origEnv };
    if (tmpDataDir) await fs.rm(tmpDataDir, { recursive: true, force: true });
  });

  it("allows cooperative admin to review season analytics (n>=5 shown, <5 hidden, missing as null) and export CSV & PDF reports", async () => {
    const adminLogin = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "admin@soily.demo", password: "demo-password" }),
      })
    );
    expect(adminLogin.status).toBe(200);
    const adminCookie = (adminLogin.headers.get("set-cookie") || "").split(";")[0];

    // Add a non-consented farmer plot to the org -> MUST be hidden from org analytics
    const unconsentedPlotRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/plots", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({
          new_farmer: {
            name: "Private Unconsented Farmer",
            village_or_woreda: "Lume",
            consent: true,
            org_id: DEMO_COOP_ORG_ID,
            org_consent: false,
          },
          name: "Private Plot",
          geometry: { type: "Point", coordinates: [39.0, 8.7] },
          area_ha: 0.5,
          last_crop: "sorghum",
        }),
      })
    );
    expect(unconsentedPlotRes.status).toBe(201);

    // Dashboard for Ada'a Farmers Cooperative
    const dashRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/orgs/${DEMO_COOP_ORG_ID}/dashboard?season=Meher`, {
        headers: { cookie: adminCookie },
      })
    );
    expect(dashRes.status).toBe(200);
    const { dashboard } = (await dashRes.json()) as {
      dashboard: {
        my_role: string;
        overview: {
          n: number;
          n_with_estimates: number;
          avg_estimated_q_per_ha: number | null;
          cost_per_quintal_etb: number | null;
          revenue_per_quintal_etb: number | null;
          harvest_completion_rate_pct: number;
        };
        crop_groups: Array<{ crop: string; n: number }>;
        hidden_small_groups_count: number;
        production_history: Array<{ year: number; season: string; n: number }>;
      };
    };

    expect(dashboard.my_role).toBe("admin");
    // Only the 5 tef plots meet n >= 5; smaller groups (<5 plots) must be hidden
    expect(dashboard.crop_groups.map((g) => g.crop)).toEqual(["tef"]);
    expect(dashboard.crop_groups[0].n).toBe(5);
    expect(dashboard.hidden_small_groups_count).toBeGreaterThanOrEqual(2);
    // Estimates exist on 3 of the 5 tef harvests (never filled in for the 2 missing ones)
    expect(dashboard.overview.n_with_estimates).toBe(3);
    expect(dashboard.overview.avg_estimated_q_per_ha).not.toBeNull();
    expect(dashboard.overview.cost_per_quintal_etb).toBeGreaterThan(0);
    expect(dashboard.overview.revenue_per_quintal_etb).toBeGreaterThan(0);
    expect(dashboard.production_history[0].n).toBe(dashboard.overview.n);

    // Belg season has 0 harvests -> missing metrics stay null (never filled in)
    const belgRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/orgs/${DEMO_COOP_ORG_ID}/dashboard?season=Belg`, {
        headers: { cookie: adminCookie },
      })
    );
    const { dashboard: belgDash } = (await belgRes.json()) as {
      dashboard: {
        overview: {
          total_yield_q: number | null;
          avg_estimated_q_per_ha: number | null;
          cost_per_quintal_etb: number | null;
        };
      };
    };
    expect(belgDash.overview.total_yield_q).toBeNull();
    expect(belgDash.overview.avg_estimated_q_per_ha).toBeNull();
    expect(belgDash.overview.cost_per_quintal_etb).toBeNull();

    // Export CSV & PDF organization reports
    const csvRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/orgs/${DEMO_COOP_ORG_ID}/report.csv?season=Belg`, {
        headers: { cookie: adminCookie },
      })
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("content-type")).toContain("text/csv");
    const csvText = await csvRes.text();
    expect(csvText).toContain("n_plots");
    expect(csvText).toContain("MISSING");

    const pdfRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/orgs/${DEMO_COOP_ORG_ID}/report.pdf?season=Meher`, {
        headers: { cookie: adminCookie },
      })
    );
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get("content-type")).toBe("application/pdf");
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    expect(pdfBuf.subarray(0, 8).toString("ascii")).toBe("%PDF-1.4");
  });

  it("restricts organization members to see ONLY their own data and supports per-farmer reports", async () => {
    const memberLogin = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "farmer@soily.demo", password: "demo-password" }),
      })
    );
    const memberCookie = (memberLogin.headers.get("set-cookie") || "").split(";")[0];

    const dashRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/orgs/${DEMO_COOP_ORG_ID}/dashboard`, {
        headers: { cookie: memberCookie },
      })
    );
    expect(dashRes.status).toBe(200);
    const { dashboard, plots } = (await dashRes.json()) as {
      dashboard: { my_role: string; overview: { n: number }; crop_groups: unknown[] };
      plots: Array<{ id: string; farmer_id: string }>;
    };
    expect(dashboard.my_role).toBe("member");
    expect(dashboard.overview.n).toBe(1);
    expect(plots).toHaveLength(1);
    // Member's own single plot is < 5, so org crop group chart stays hidden
    expect(dashboard.crop_groups).toHaveLength(0);

    // Member CANNOT access another farmer's summary/report
    const otherFarmerRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/farmers/11111111-1111-1111-1111-111111111104/summary", {
        headers: { cookie: memberCookie },
      })
    );
    expect(otherFarmerRes.status).toBe(404);

    // Member CAN access their own farmer season-over-season summary & PDF/CSV reports
    const myFarmerId = plots[0].farmer_id;
    const mySummaryRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/farmers/${myFarmerId}/summary`, {
        headers: { cookie: memberCookie },
      })
    );
    expect(mySummaryRes.status).toBe(200);

    const myPdfRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/farmers/${myFarmerId}/report.pdf`, {
        headers: { cookie: memberCookie },
      })
    );
    expect(myPdfRes.status).toBe(200);
    expect(myPdfRes.headers.get("content-type")).toBe("application/pdf");
  });

  it("enforces admin-only org invites, idempotent duplicate membership, 404 unknown email, and blocks unauthorized org_id on plot creation", async () => {
    const adminLogin = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "admin@soily.demo", password: "demo-password" }),
      })
    );
    const adminCookie = (adminLogin.headers.get("set-cookie") || "").split(";")[0];

    const memberLogin = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "farmer@soily.demo", password: "demo-password" }),
      })
    );
    const memberCookie = (memberLogin.headers.get("set-cookie") || "").split(";")[0];

    // Non-admin cannot invite members (403)
    const nonAdminInvite = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/orgs/${DEMO_COOP_ORG_ID}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: memberCookie },
        body: JSON.stringify({ email: "agent@soily.demo", role: "agent" }),
      })
    );
    expect(nonAdminInvite.status).toBe(403);

    // Unknown user email returns 404
    const unknownInvite = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/orgs/${DEMO_COOP_ORG_ID}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({ email: "nobody@soily.demo", role: "agent" }),
      })
    );
    expect(unknownInvite.status).toBe(404);

    // Duplicate invite is idempotent (201)
    const dupInvite = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/orgs/${DEMO_COOP_ORG_ID}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({ email: "agent@soily.demo", role: "agent" }),
      })
    );
    expect(dupInvite.status).toBe(201);

    // Member/non-agent cannot assign plot to an org via client-supplied org_id (403)
    const spoofedOrgPlot = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/plots", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: memberCookie },
        body: JSON.stringify({
          new_farmer: {
            name: "Spoofed Org Farmer",
            village_or_woreda: "Ada'a",
            consent: true,
            org_id: DEMO_COOP_ORG_ID,
            org_consent: true,
          },
          name: "Unauthorized Org Plot",
          geometry: { type: "Point", coordinates: [38.98, 8.75] },
          area_ha: 0.5,
        }),
      })
    );
    expect(spoofedOrgPlot.status).toBe(403);
  });
});
