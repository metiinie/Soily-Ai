import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { buildExplainSystemPrompt } from "../../src/providers/llm/types";
import { handleApiRequest } from "../../src/router";

describe("Explain (STT -> grounded LLM -> TTS) and Harvest loop", () => {
  const origEnv = { ...process.env };
  let tmpDataDir = "";

  beforeAll(async () => {
    tmpDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-exp-harv-"));
    origEnv.SOILY_DATA_DIR = tmpDataDir;
    process.env.SOILY_DATA_DIR = tmpDataDir;
  });

  afterEach(() => {
    process.env = { ...origEnv };
  });

  afterAll(async () => {
    delete process.env.SOILY_DATA_DIR;
    if (tmpDataDir) await fs.rm(tmpDataDir, { recursive: true, force: true });
  });

  it("includes required grounding rules in Explain system prompt", () => {
    const promptAm = buildExplainSystemPrompt("am");
    expect(promptAm).toContain("Use ONLY the plot data, soil snapshot and plan provided as context.");
    expect(promptAm).toContain("Never give fertilizer amounts that are not in the plan.");
    expect(promptAm).toContain("Amharic (Ge'ez script)");

    const promptOm = buildExplainSystemPrompt("om");
    expect(promptOm).toContain("Afaan Oromo (Latin script)");
  });

  it("answers grounded Explain questions with private TTS audio, and hides speech when SPEECH_PROVIDER=none", async () => {
    const loginRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "farmer@soily.demo", password: "demo-password" }),
      })
    );
    const cookie = (loginRes.headers.get("set-cookie") || "").split(";")[0];

    const plotsRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/plots", { headers: { cookie } })
    );
    const { plots } = (await plotsRes.json()) as { plots: Array<{ id: string }> };
    const plotId = plots[0].id;

    // Generate plan first so Explain has both snapshot & plan context
    const planRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plotId}/plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ season: "Meher", year: 2026, language: "am" }),
      })
    );
    expect(planRes.status).toBe(201);

    // 1. Explain in Amharic with mock speech enabled
    process.env.SPEECH_PROVIDER = "mock";
    const expRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plotId}/explain`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          question: "ይህ ሰብል ለምን ተመረጠ?",
          language: "am",
          withAudio: true,
        }),
      })
    );
    expect(expRes.status).toBe(200);
    const expBody = (await expRes.json()) as {
      assistantMessage: { text: string; audio_path: string | null };
    };
    expect(expBody.assistantMessage.text).toContain("6.4");
    expect(expBody.assistantMessage.audio_path).toBeTruthy();

    // Audio is readable by owner
    const audioRes = await handleApiRequest(
      new Request(
        `http://127.0.0.1:4000/api/media/${encodeURIComponent(expBody.assistantMessage.audio_path!)}`,
        { headers: { cookie } }
      )
    );
    expect(audioRes.status).toBe(200);

    // 2. When SPEECH_PROVIDER=none, /api/config reports speechEnabled: false and explain skips TTS
    process.env.SPEECH_PROVIDER = "none";
    const cfgRes = await handleApiRequest(new Request("http://127.0.0.1:4000/api/config"));
    const cfg = (await cfgRes.json()) as { speechEnabled: boolean };
    expect(cfg.speechEnabled).toBe(false);

    const expNoSpeech = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plotId}/explain`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ question: "Why this crop?", language: "om", withAudio: true }),
      })
    );
    const noSpeechBody = (await expNoSpeech.json()) as {
      assistantMessage: { text: string; audio_path: string | null };
    };
    expect(noSpeechBody.assistantMessage.audio_path).toBeNull();
    expect(noSpeechBody.assistantMessage.text).toContain("6.4");
  });

  it("saves harvest records (yield, cost, price, optional estimate) and enforces owner RLS", async () => {
    const farmerLogin = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "farmer@soily.demo", password: "demo-password" }),
      })
    );
    const farmerCookie = (farmerLogin.headers.get("set-cookie") || "").split(";")[0];

    const agentLogin = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "agent@soily.demo", password: "demo-password" }),
      })
    );
    const agentCookie = (agentLogin.headers.get("set-cookie") || "").split(";")[0];

    const plotsRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/plots", { headers: { cookie: farmerCookie } })
    );
    const { plots } = (await plotsRes.json()) as { plots: Array<{ id: string }> };
    const plotId = plots[0].id;

    const saveRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plotId}/harvest`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: farmerCookie },
        body: JSON.stringify({
          season: "Meher",
          year: 2026,
          crop: "tef",
          yield_quintal: 13.5,
          total_cost_etb: 6000,
          price_etb_per_quintal: 5400,
          estimated_yield_quintal: 12,
        }),
      })
    );
    expect(saveRes.status).toBe(201);

    const listRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plotId}/harvest`, {
        headers: { cookie: farmerCookie },
      })
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { harvests: Array<{ yield_quintal: number }> };
    expect(listBody.harvests[0].yield_quintal).toBe(13.5);

    // Cross-user access blocked
    const crossRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plotId}/harvest`, {
        headers: { cookie: agentCookie },
      })
    );
    expect(crossRes.status).toBe(404);
  });
});
