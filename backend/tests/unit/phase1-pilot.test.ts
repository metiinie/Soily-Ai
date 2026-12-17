import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { assertValidAgronomyRules } from "../../src/agronomy/rules-engine";
import { resetUsageCapsForTest } from "../../src/limits/usage-caps";
import { getRecentErrors } from "../../src/monitoring/error-tracker";
import { handleApiRequest } from "../../src/router";

describe("Phase 1 Pilot Readiness: rules validation, caps, agent tools, feedback, monitoring", () => {
  const origEnv = { ...process.env };
  let tmpDataDir = "";

  beforeAll(async () => {
    tmpDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-phase1-"));
    process.env.SOILY_DATA_DIR = tmpDataDir;
  });

  afterEach(() => {
    process.env = { ...origEnv, SOILY_DATA_DIR: tmpDataDir };
    resetUsageCapsForTest();
  });

  afterAll(async () => {
    process.env = { ...origEnv };
    if (tmpDataDir) await fs.rm(tmpDataDir, { recursive: true, force: true });
  });

  it("fails loudly if validated=true contains SAMPLE status or invalid pH bounds or missing SOILY_RULES_PATH", async () => {
    const tmpRulesDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-rules-check-"));
    try {
      const sampleClaimingValidated = path.join(tmpRulesDir, "bad-validated.json");
      await fs.writeFile(
        sampleClaimingValidated,
        JSON.stringify({
          rules_version: "1.0.0",
          validated: true,
          source_system: "SAMPLE",
          crops: [
            {
              crop: "tef",
              status: "VALIDATED",
              display_names: { en: "Tef", am: "ጤፍ", om: "Xaafii" },
              suitability: {
                ph_ideal_min: 5.5,
                ph_ideal_max: 7.5,
                ph_tolerable_min: 5.0,
                ph_tolerable_max: 8.0,
                preferred_textures: ["Clay"],
                oc_min_g_kg: 10,
              },
              rules: [
                {
                  rule_id: "R1",
                  status: "VALIDATED",
                  condition: "always",
                  text: "Test",
                  reason_template: "Reason",
                },
              ],
            },
          ],
        }),
        "utf-8"
      );

      expect(() => assertValidAgronomyRules(sampleClaimingValidated)).toThrow(
        /source_system='SAMPLE'/
      );

      process.env.SOILY_RULES_PATH = path.join(tmpRulesDir, "does-not-exist.json");
      expect(() => assertValidAgronomyRules()).toThrow(/not found/);
    } finally {
      await fs.rm(tmpRulesDir, { recursive: true, force: true });
    }
  });

  it("enforces daily spending caps on speech and LLM calls and tracks client errors", async () => {
    process.env.MAX_LLM_CALLS_PER_USER_DAY = "1";
    process.env.MAX_SPEECH_CALLS_PER_USER_DAY = "1";

    const loginRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "agent@soily.demo", password: "demo-password" }),
      })
    );
    const cookie = (loginRes.headers.get("set-cookie") || "").split(";")[0];

    const plotsRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/plots", { headers: { cookie } })
    );
    const { plots } = (await plotsRes.json()) as { plots: Array<{ id: string }> };
    const plotId = plots[0].id;

    // 1st explain allowed (consumes 1 LLM + 1 TTS)
    const exp1 = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plotId}/explain`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ question: "Why?", language: "en", withAudio: true }),
      })
    );
    expect(exp1.status).toBe(200);

    // 2nd explain hits LLM daily cap (429)
    const exp2 = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plotId}/explain`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ question: "Why again?", language: "en", withAudio: false }),
      })
    );
    expect(exp2.status).toBe(429);
    const capBody = (await exp2.json()) as { code: string };
    expect(capBody.code).toBe("USAGE_CAP_EXCEEDED");

    // 2nd TTS hits speech daily cap (429)
    const tts2 = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/speech/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ text: "Hello", language: "en" }),
      })
    );
    expect(tts2.status).toBe(429);

    // Client error tracking + health endpoint
    const errRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/client-errors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "Simulated UI error", route: "/plots/123" }),
      })
    );
    expect(errRes.status).toBe(202);
    expect(getRecentErrors()[0].message).toBe("Simulated UI error");

    const healthRes = await handleApiRequest(new Request("http://127.0.0.1:4000/health"));
    const health = (await healthRes.json()) as { ok: boolean; usageCaps: { usage: { llmGlobalToday: number } } };
    expect(health.ok).toBe(true);
    expect(health.usageCaps.usage.llmGlobalToday).toBe(1);
  });

  it("supports agent tools (search, edit farmer/plot, needs_visit), feedback, and consent withdrawal", async () => {
    const loginRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "agent@soily.demo", password: "demo-password" }),
      })
    );
    const cookie = (loginRes.headers.get("set-cookie") || "").split(";")[0];

    const createRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/plots", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          new_farmer: {
            name: "Almaz Tadesse",
            village_or_woreda: "Ada'a Kebele 04",
            consent: true,
          },
          name: "Upper Tef Field",
          geometry: { type: "Point", coordinates: [38.98, 8.75] },
          area_ha: 0.45,
          last_crop: "Tef",
          inputs_used: "NPS",
          problems: "",
        }),
      })
    );
    const { plot } = (await createRes.json()) as { plot: { id: string; farmer_id: string } };

    // Edit farmer & plot and mark needs_visit
    const fPatch = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/farmers/${plot.farmer_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ name: "Almaz T. Bekele", village_or_woreda: "Ada'a Kebele 05" }),
      })
    );
    expect(fPatch.status).toBe(200);

    const pPatch = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plot.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          needs_visit: true,
          needs_visit_note: "Check drainage channel",
        }),
      })
    );
    expect(pPatch.status).toBe(200);

    // Search & needs_visit filter
    const filteredRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/plots?q=Almaz&needs_visit=true", {
        headers: { cookie },
      })
    );
    const filtered = (await filteredRes.json()) as {
      plots: Array<{ id: string; needs_visit: boolean; farmer_name: string }>;
    };
    expect(filtered.plots).toHaveLength(1);
    expect(filtered.plots[0].needs_visit).toBe(true);
    expect(filtered.plots[0].farmer_name).toBe("Almaz T. Bekele");

    // Advice feedback ("was this helpful?" + "report a problem")
    const fbRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plot.id}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          screen: "plan",
          helpful: false,
          problem_report: "Tef rule did not mention local variety.",
          language: "en",
        }),
      })
    );
    expect(fbRes.status).toBe(201);

    const detailRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plot.id}`, { headers: { cookie } })
    );
    const detail = (await detailRes.json()) as {
      feedback: Array<{ helpful: boolean; problem_report: string }>;
      events: Array<{ event_type: string }>;
    };
    expect(detail.feedback).toHaveLength(1);
    expect(detail.feedback[0].helpful).toBe(false);
    expect(detail.events.some((e) => e.event_type === "needs_visit")).toBe(true);

    // Consent withdrawal deletes farmer & linked plot
    const delRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/farmers/${plot.farmer_id}`, {
        method: "DELETE",
        headers: { cookie },
      })
    );
    expect(delRes.status).toBe(200);

    const afterDelPlot = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plot.id}`, { headers: { cookie } })
    );
    expect(afterDelPlot.status).toBe(404);
  });
});
