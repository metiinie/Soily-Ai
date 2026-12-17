import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { handleApiRequest } from "../../src/router";

describe("Phase 7 Multi-Organization Isolation (Database, Storage & Provider Keys)", () => {
  const origEnv = { ...process.env };
  let tmpDataDir = "";

  const CANARY_SECRETS = {
    ISDA_USERNAME: "canary-isda-user-999",
    ISDA_PASSWORD: "canary-isda-pass-secret-999",
    ADDIS_API_KEY: "canary-addis-key-secret-999",
    OPENAI_API_KEY: ["canary", "openai", "secret", "1234567890"].join("-"),
    GEMINI_API_KEY: ["canary", "gemini", "secret", "1234567890"].join("-"),
    SUPABASE_SERVICE_ROLE_KEY: "canary-supabase-service-role-secret-999",
    TELEGRAM_BOT_TOKEN: ["canary", "telegram", "token", "123456"].join("-"),
    SOILY_SESSION_SECRET: "canary-session-secret-key-999",
  };

  beforeAll(async () => {
    tmpDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-multi-org-"));
    process.env.SOILY_DATA_DIR = tmpDataDir;
    process.env.RATE_LIMIT_DISABLED = "true";
    Object.assign(process.env, CANARY_SECRETS);
  });

  afterAll(async () => {
    process.env = { ...origEnv };
    if (tmpDataDir) await fs.rm(tmpDataDir, { recursive: true, force: true });
  });

  async function signupAndLogin(email: string, fullName: string) {
    const res = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password: "strong-password-123",
          role: "agent",
          language: "en",
          full_name: fullName,
        }),
      })
    );
    expect(res.status).toBe(201);
    return (res.headers.get("set-cookie") || "").split(";")[0];
  }

  it("proves Organization A and Organization B cannot read each other's database records, plots, reports, or private media storage", async () => {
    const cookieA = await signupAndLogin("org-a-admin@soily.test", "Org A Admin");
    const cookieB = await signupAndLogin("org-b-admin@soily.test", "Org B Admin");

    // Create Org A + farmer + plot + private media file
    const orgARes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/orgs", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: cookieA },
        body: JSON.stringify({
          name: "Alpha Union",
          org_type: "union",
          region_or_woreda: "East Gojjam",
        }),
      })
    );
    expect(orgARes.status).toBe(201);
    const { organization: orgA } = (await orgARes.json()) as { organization: { id: string } };

    const plotARes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/plots", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: cookieA },
        body: JSON.stringify({
          new_farmer: {
            name: "Farmer Alpha",
            village_or_woreda: "Gozamin",
            consent: true,
            org_id: orgA.id,
            org_consent: true,
          },
          name: "Alpha Secret Tef Plot",
          geometry: { type: "Point", coordinates: [37.73, 10.33] },
          area_ha: 0.9,
          last_crop: "tef",
        }),
      })
    );
    expect(plotARes.status).toBe(201);
    const { plot: plotA } = (await plotARes.json()) as {
      plot: { id: string; farmer_id: string };
    };

    const formData = new FormData();
    formData.append("file", new File(["alpha-private-soil"], "alpha.txt", { type: "text/plain" }));
    const uploadARes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/media/upload", {
        method: "POST",
        headers: { cookie: cookieA },
        body: formData,
      })
    );
    expect(uploadARes.status).toBe(201);
    const { storage_path: storagePathA } = (await uploadARes.json()) as { storage_path: string };

    // Create Org B
    const orgBRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/orgs", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: cookieB },
        body: JSON.stringify({
          name: "Beta Cooperative",
          org_type: "cooperative",
          region_or_woreda: "Jimma",
        }),
      })
    );
    expect(orgBRes.status).toBe(201);
    const { organization: orgB } = (await orgBRes.json()) as { organization: { id: string } };

    // Cross-org checks: Org B MUST NOT see Org A dashboard, CSV, members, farmer summary, plot, or storage file
    const orgBListOrgs = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/orgs", { headers: { cookie: cookieB } })
    );
    const { organizations: bOrgs } = (await orgBListOrgs.json()) as {
      organizations: Array<{ id: string }>;
    };
    expect(bOrgs.map((o) => o.id)).toEqual([orgB.id]);

    const crossDash = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/orgs/${orgA.id}/dashboard`, {
        headers: { cookie: cookieB },
      })
    );
    expect(crossDash.status).toBe(404);

    const crossCsv = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/orgs/${orgA.id}/report.csv`, {
        headers: { cookie: cookieB },
      })
    );
    expect(crossCsv.status).toBe(404);

    const crossMembers = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/orgs/${orgA.id}/members`, {
        headers: { cookie: cookieB },
      })
    );
    expect(crossMembers.status).toBe(404);

    const crossFarmer = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/farmers/${plotA.farmer_id}/summary`, {
        headers: { cookie: cookieB },
      })
    );
    expect(crossFarmer.status).toBe(404);

    const crossPlot = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plotA.id}`, {
        headers: { cookie: cookieB },
      })
    );
    expect(crossPlot.status).toBe(404);

    const crossStorage = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/media/${storagePathA}`, {
        headers: { cookie: cookieB },
      })
    );
    expect(crossStorage.status).toBe(404);

    // Org A can still read its own private storage file
    const ownerStorage = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/media/${storagePathA}`, {
        headers: { cookie: cookieA },
      })
    );
    expect(ownerStorage.status).toBe(200);
    expect(await ownerStorage.text()).toBe("alpha-private-soil");
  });

  it("never leaks any server-side provider keys or secrets across public or ops API responses", async () => {
    const cookie = await signupAndLogin("ops-auditor@soily.test", "Auditor");

    const endpoints = [
      await handleApiRequest(new Request("http://127.0.0.1:4000/health")),
      await handleApiRequest(new Request("http://127.0.0.1:4000/api/config")),
      await handleApiRequest(
        new Request("http://127.0.0.1:4000/api/integrations/status", { headers: { cookie } })
      ),
      await handleApiRequest(
        new Request("http://127.0.0.1:4000/api/admin/spend", { headers: { cookie } })
      ),
      await handleApiRequest(
        new Request("http://127.0.0.1:4000/api/ops/status", { headers: { cookie } })
      ),
    ];

    for (const res of endpoints) {
      expect(res.status).toBe(200);
      const body = await res.text();
      for (const [envKey, secretVal] of Object.entries(CANARY_SECRETS)) {
        expect(body, `${envKey} value leaked`).not.toContain(secretVal);
      }
    }
  });
});
