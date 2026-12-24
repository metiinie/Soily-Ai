import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { assertProductionChannelConfig, limitToTwoSentences } from "../../src/channels";
import { LiveIvrGatewayAdapter } from "../../src/channels/ivr";
import { LiveSmsGatewayAdapter } from "../../src/channels/sms";
import { resetUsageCapsForTest } from "../../src/limits/usage-caps";
import { handleApiRequest } from "../../src/router";

describe("Phase 3 Channels: Telegram voice, SMS & IVR mocks, opt-in/out, read-back harvest, and admin spend", () => {
  const origEnv = { ...process.env };
  let tmpDataDir = "";

  beforeAll(async () => {
    tmpDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-channels-"));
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

  it("enforces two-sentence limit for SMS/IVR and blocks live SMS/IVR without a gateway agreement", async () => {
    const fourSentences =
      "Sentence one. Sentence two! Sentence three? Sentence four.";
    expect(limitToTwoSentences(fourSentences)).toBe("Sentence one. Sentence two!");

    const amSentences = "መልእክት አንድ። መልእክት ሁለት። መልእክት ሶስት።";
    expect(limitToTwoSentences(amSentences)).toBe("መልእክት አንድ። መልእክት ሁለት።");

    const liveSms = new LiveSmsGatewayAdapter();
    await expect(
      liveSms.sendMessage({ recipient: "+251911000000", text: "Hi", language: "en" })
    ).rejects.toThrow(/gateway agreement/i);

    const liveIvr = new LiveIvrGatewayAdapter();
    await expect(
      liveIvr.sendMessage({ recipient: "+251911000000", text: "Hi", language: "en" })
    ).rejects.toThrow(/gateway agreement/i);
  });

  it("runs full Telegram loop: opt-in -> alert delivery -> voice Why? -> harvest with number read-back confirmation", async () => {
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

    // 1. Link Telegram in Amharic with opt-in
    const linkRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/channels/links", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          plot_id: plotId,
          channel: "telegram",
          phone_e164: "0911223344",
          external_user_id: "tg-chat-101",
          language: "am",
          opt_in_now: true,
        }),
      })
    );
    expect(linkRes.status).toBe(201);
    const { link } = (await linkRes.json()) as { link: { id: string; phone_e164: string; status: string } };
    expect(link.phone_e164).toBe("+251911223344");
    expect(link.status).toBe("opted_in");

    // 2. Trigger Watch dry-spell alert -> automatically delivered to Telegram
    const watchRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plotId}/watch`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          mode: "replay",
          language: "am",
          days: [
            {
              observedDate: "2026-07-11",
              weather: { past_7d_rain_mm: 3, max_daily_rain_mm: 1, dry_days_streak: 6 },
              satellite: { status: "ok", ndvi_range: [0.35, 0.45], greenness_cue: "moderate" },
              peerMedianNdvi: 0.42,
            },
          ],
        }),
      })
    );
    expect(watchRes.status).toBe(200);

    // 3. Farmer sends Telegram voice note asking "Why this alert?" -> voice reply out
    const fakeVoiceB64 = Buffer.from("RIFFmockvoice").toString("base64");
    const whyRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/channels/webhook/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          external_user_id: "tg-chat-101",
          voice_base64: fakeVoiceB64,
          voice_mime_type: "audio/ogg",
          voice_transcript_hint: "ይህ ማስጠንቀቂያ ለምን?",
        }),
      })
    );
    expect(whyRes.status).toBe(200);
    const whyJson = (await whyRes.json()) as { replyText: string; audioPath: string | null };
    expect(whyJson.replyText).toContain("WATCH-DRY-01");
    expect(whyJson.audioPath).toBeTruthy();

    // 4. Farmer records harvest over Telegram with mandatory number read-back & YES confirmation
    const sendTg = (payload: Record<string, unknown>) =>
      handleApiRequest(
        new Request("http://127.0.0.1:4000/api/channels/webhook/telegram", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ external_user_id: "tg-chat-101", ...payload }),
        })
      );

    const hStart = await (await sendTg({ text: "ምርት" })).json();
    expect(hStart.sessionStep).toBe("awaiting_yield");

    // Speak 12, then correct to 14 before saying YES ("አዎ")
    const y1 = await (
      await sendTg({ voice_base64: fakeVoiceB64, voice_transcript_hint: "12" })
    ).json();
    expect(y1.sessionStep).toBe("confirm_yield");
    expect(y1.replyText).toContain("12");

    const yCorrect = await (await sendTg({ text: "14" })).json();
    expect(yCorrect.sessionStep).toBe("confirm_yield");
    expect(yCorrect.replyText).toContain("14");

    // Confirm yield -> asks cost
    const yConfirm = await (await sendTg({ text: "አዎ" })).json();
    expect(yConfirm.sessionStep).toBe("awaiting_cost");

    // Cost: 5000 -> read-back -> YES
    const c1 = await (await sendTg({ text: "5000" })).json();
    expect(c1.sessionStep).toBe("confirm_cost");
    expect(c1.replyText).toContain("5000");
    const cConfirm = await (await sendTg({ text: "አዎ" })).json();
    expect(cConfirm.sessionStep).toBe("awaiting_price");

    // Price: 5500 -> read-back -> YES -> saved to plot!
    const p1 = await (await sendTg({ text: "5500" })).json();
    expect(p1.sessionStep).toBe("confirm_price");
    expect(p1.replyText).toContain("5500");
    const pConfirm = await (await sendTg({ text: "አዎ" })).json();
    expect(pConfirm.sessionStep).toBe("idle");
    expect(pConfirm.harvestSaved).toBeTruthy();
    expect(pConfirm.harvestSaved.plot_id).toBe(plotId);
    expect(pConfirm.harvestSaved.yield_quintal).toBe(14);
    expect(pConfirm.harvestSaved.total_cost_etb).toBe(5000);
    expect(pConfirm.harvestSaved.price_etb_per_quintal).toBe(5500);
  });

  it("runs SMS and IVR flows on mock gateways, enforces opt-out and spend caps, and serves admin spend view", async () => {
    process.env.MAX_IVR_MINUTES_PER_USER_DAY = "1";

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

    // Link SMS (pending -> opt-in via START -> harvest -> opt-out via STOP)
    await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/channels/links", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          plot_id: plotId,
          channel: "sms",
          phone_e164: "+251922334455",
          language: "om",
          opt_in_now: false,
        }),
      })
    );

    const smsOptIn = await (
      await handleApiRequest(
        new Request("http://127.0.0.1:4000/api/channels/webhook/sms", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone_e164: "+251922334455", text: "JALQABI" }),
        })
      )
    ).json();
    expect(smsOptIn.linkStatus).toBe("opted_in");

    // SMS harvest flow with read-back
    const sendSms = (text: string) =>
      handleApiRequest(
        new Request("http://127.0.0.1:4000/api/channels/webhook/sms", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone_e164: "+251922334455", text }),
        })
      ).then((r) => r.json());

    await sendSms("OOMISHA");
    const sYield = await sendSms("10");
    expect(sYield.replyText).toContain("10");
    await sendSms("EEYYEE");
    await sendSms("3000");
    await sendSms("EEYYEE");
    await sendSms("4800");
    const sDone = await sendSms("EEYYEE");
    expect(sDone.harvestSaved.yield_quintal).toBe(10);

    // Opt-out in Afaan Oromo
    const smsStop = await sendSms("DHAABI");
    expect(smsStop.linkStatus).toBe("opted_out");

    // Link IVR & test call minutes cap
    await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/channels/links", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          plot_id: plotId,
          channel: "ivr",
          phone_e164: "+251933445566",
          language: "en",
          opt_in_now: true,
        }),
      })
    );

    const ivr1 = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/channels/webhook/ivr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone_e164: "+251933445566",
          text: "Why this crop?",
          call_minutes: 0.8,
        }),
      })
    );
    expect(ivr1.status).toBe(200);

    const ivr2 = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/channels/webhook/ivr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone_e164: "+251933445566",
          text: "Why again?",
          call_minutes: 0.8,
        }),
      })
    );
    expect(ivr2.status).toBe(429);

    // Admin spend endpoint returns speech, LLM, SMS, IVR minutes, and logs
    const spendRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/admin/spend", { headers: { cookie } })
    );
    expect(spendRes.status).toBe(200);
    const spend = (await spendRes.json()) as {
      usage: {
        speechGlobalToday: number;
        llmGlobalToday: number;
        smsGlobalToday: number;
        ivrMinutesGlobalToday: number;
        estimatedSpendEtb: number;
      };
      recentLogs: unknown[];
    };
    expect(spend.usage.smsGlobalToday).toBeGreaterThan(0);
    expect(spend.usage.ivrMinutesGlobalToday).toBeCloseTo(0.8, 1);
    expect(spend.usage.estimatedSpendEtb).toBeGreaterThan(0);
    expect(spend.recentLogs.length).toBeGreaterThan(0);
  });

  it("rejects unauthorized or replayed webhooks and fails closed in production for unconfigured live channels", async () => {
    process.env.TELEGRAM_WEBHOOK_SECRET = "tg-secret-xyz";
    process.env.CHANNEL_WEBHOOK_SECRET = "ch-secret-xyz";

    // Wrong Telegram secret -> 403
    const badTg = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/channels/webhook/telegram", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-telegram-bot-api-secret-token": "wrong",
        },
        body: JSON.stringify({ external_user_id: "tg-chat-101", text: "Hi" }),
      })
    );
    expect(badTg.status).toBe(403);

    // Wrong SMS secret -> 403
    const badSms = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/channels/webhook/sms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone_e164: "+251922334455", text: "START" }),
      })
    );
    expect(badSms.status).toBe(403);

    // Replay event deduplication on Telegram update_id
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
    await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/channels/links", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          plot_id: plots[0].id,
          channel: "telegram",
          phone_e164: "+251911556677",
          external_user_id: "tg-dedup-1",
          language: "en",
          opt_in_now: true,
        }),
      })
    );

    const firstEvt = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/channels/webhook/telegram", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-telegram-bot-api-secret-token": "tg-secret-xyz",
        },
        body: JSON.stringify({
          update_id: 998877,
          message: { chat: { id: "tg-dedup-1" }, text: "WHY" },
        }),
      })
    );
    expect(firstEvt.status).toBe(200);

    const replayEvt = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/channels/webhook/telegram", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-telegram-bot-api-secret-token": "tg-secret-xyz",
        },
        body: JSON.stringify({
          update_id: 998877,
          message: { chat: { id: "tg-dedup-1" }, text: "WHY" },
        }),
      })
    );
    expect(replayEvt.status).toBe(200);
    expect(((await replayEvt.json()) as { duplicate: boolean }).duplicate).toBe(true);

    // Production fail-closed guard when SMS_PROVIDER=live without gateway agreement
    process.env.SOILY_ENV = "production";
    process.env.SMS_PROVIDER = "live";
    process.env.SMS_GATEWAY_AGREEMENT = "false";
    expect(() => assertProductionChannelConfig()).toThrow(/SMS_GATEWAY_AGREEMENT/);
    const prodBlockedSms = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/channels/webhook/sms", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-channel-webhook-secret": "ch-secret-xyz",
        },
        body: JSON.stringify({ phone_e164: "+251922334455", text: "START" }),
      })
    );
    expect(prodBlockedSms.status).toBe(503);
  });
});
