import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  clearSatelliteCacheForTest,
  clearWeatherCacheForTest,
  createSatelliteProvider,
  createWeatherProvider,
} from "../../src/providers";
import { handleApiRequest } from "../../src/router";

describe("Phase 2 Watch: activity log, crop calendar, provider caching, 7-day replay, mute, and Why-this-alert", () => {
  const origEnv = { ...process.env };
  let tmpDataDir = "";

  beforeAll(async () => {
    tmpDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-watch-"));
    process.env.SOILY_DATA_DIR = tmpDataDir;
  });

  afterEach(() => {
    process.env = { ...origEnv, SOILY_DATA_DIR: tmpDataDir };
    clearWeatherCacheForTest();
    clearSatelliteCacheForTest();
  });

  afterAll(async () => {
    process.env = { ...origEnv };
    if (tmpDataDir) await fs.rm(tmpDataDir, { recursive: true, force: true });
  });

  it("caches weather and satellite results with licence metadata and returns no_data when satellite is cloudy", async () => {
    const weatherProv = createWeatherProvider();
    const w1 = await weatherProv.getForecast(8.75, 38.98, "2026-07-01");
    const w2 = await weatherProv.getForecast(8.75, 38.98, "2026-07-01");
    expect(w1.cached).toBe(false);
    expect(w2.cached).toBe(true);
    expect(w1.licence.dataset).toContain("CHIRPS");

    const satProv = createSatelliteProvider();
    const s1 = await satProv.getVegetationCue(8.75, 38.98, "2026-07-01");
    const s2 = await satProv.getVegetationCue(8.75, 38.98, "2026-07-01");
    expect(s1.cached).toBe(false);
    expect(s2.cached).toBe(true);
    expect(s1.licence.licence).toContain("Copernicus");

    // Verify cloudy/no_data invariant on a coordinate/date that yields cloud > 40%
    let foundCloudy = false;
    for (let d = 1; d <= 15; d++) {
      const obs = await satProv.getVegetationCue(8.75 + d * 0.1, 38.98, `2026-07-0${Math.min(d, 9)}`);
      if (obs.status === "no_data") {
        expect(obs.ndvi_range).toBeNull();
        expect(obs.greenness_cue).toBe("no_data");
        foundCloudy = true;
        break;
      }
    }
    expect(foundCloudy).toBe(true);
  });

  it("replays a week of sample data with expected alerts, zero duplicates, cloudy no_data handling, mute, and voice explanation", async () => {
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

    // 1. Log planting & input activity (30 days ago -> tillering stage)
    const today = new Date().toISOString().slice(0, 10);
    const thirtyDaysAgo = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
    const actRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plotId}/activities`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          season: "Meher",
          year: 2026,
          crop: "tef",
          planting_date: thirtyDaysAgo,
          activity_type: "fertilizer",
          input_type: "NPS",
          amount: "50 kg",
          activity_date: today,
        }),
      })
    );
    expect(actRes.status).toBe(201);

    // Verify "this week" card reflects tillering stage and validated: false
    const watchGet = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plotId}/watch?lang=en`, {
        headers: { cookie },
      })
    );
    const watchInit = (await watchGet.json()) as {
      this_week: { crop: string; crop_stage_id: string; validated: boolean; has_planting_date: boolean };
    };
    expect(watchInit.this_week.crop).toBe("tef");
    expect(watchInit.this_week.crop_stage_id).toBe("tillering_weeding");
    expect(watchInit.this_week.validated).toBe(false);
    expect(watchInit.this_week.has_planting_date).toBe(true);

    // 2. Replay 7 days of sample data
    const replayRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plotId}/watch`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          mode: "replay",
          language: "am",
          days: [
            // Day 1: Normal
            {
              observedDate: "2026-07-10",
              weather: { past_7d_rain_mm: 32, max_daily_rain_mm: 12, dry_days_streak: 1 },
              satellite: { status: "ok", ndvi_range: [0.38, 0.48], greenness_cue: "moderate" },
              peerMedianNdvi: 0.44,
            },
            // Day 2: Dry spell triggers WATCH-DRY-01
            {
              observedDate: "2026-07-11",
              weather: { past_7d_rain_mm: 4, max_daily_rain_mm: 2, dry_days_streak: 6 },
              satellite: { status: "ok", ndvi_range: [0.36, 0.44], greenness_cue: "moderate" },
              peerMedianNdvi: 0.44,
            },
            // Day 3: Dry spell continues -> must be deduplicated (cooldown)
            {
              observedDate: "2026-07-12",
              weather: { past_7d_rain_mm: 3, max_daily_rain_mm: 1, dry_days_streak: 7 },
              satellite: { status: "ok", ndvi_range: [0.35, 0.43], greenness_cue: "moderate" },
              peerMedianNdvi: 0.44,
            },
            // Day 4: Cloudy satellite -> must record vegetation_status = no_data and NOT fire vegetation_drop
            {
              observedDate: "2026-07-13",
              weather: { past_7d_rain_mm: 25, max_daily_rain_mm: 10, dry_days_streak: 0 },
              satellite: {
                status: "no_data",
                no_data_reason: "cloudy",
                cloud_cover_pct: 82,
                ndvi_range: null,
                greenness_cue: "no_data",
              },
              peerMedianNdvi: 0.45,
            },
            // Day 5: Clear satellite shows vegetation drop vs peers -> triggers WATCH-VEG-01
            {
              observedDate: "2026-07-14",
              weather: { past_7d_rain_mm: 28, max_daily_rain_mm: 12, dry_days_streak: 1 },
              satellite: { status: "ok", ndvi_range: [0.22, 0.28], greenness_cue: "low" },
              peerMedianNdvi: 0.45,
            },
            // Day 6: Vegetation drop continues -> deduplicated
            {
              observedDate: "2026-07-15",
              weather: { past_7d_rain_mm: 30, max_daily_rain_mm: 11, dry_days_streak: 1 },
              satellite: { status: "ok", ndvi_range: [0.21, 0.27], greenness_cue: "low" },
              peerMedianNdvi: 0.45,
            },
            // Day 7: Heavy rain -> triggers WATCH-RAIN-01 (3rd unique alert in the week)
            {
              observedDate: "2026-07-16",
              weather: { past_7d_rain_mm: 96, max_daily_rain_mm: 42, dry_days_streak: 0 },
              satellite: { status: "ok", ndvi_range: [0.36, 0.46], greenness_cue: "moderate" },
              peerMedianNdvi: 0.45,
            },
          ],
        }),
      })
    );
    expect(replayRes.status).toBe(200);
    const replay = (await replayRes.json()) as {
      indicators: Array<{ observed_date: string; vegetation_status: string; ndvi_range: number[] | null }>;
      alertsCreated: Array<{
        id: string;
        event_type: string;
        payload: { voice_audio_path?: string | null; rain_7d_mm?: number };
      }>;
      suppressed: Array<{ observedDate: string; alert_type: string; reason: string }>;
    };

    expect(replay.indicators).toHaveLength(7);
    const cloudyDay = replay.indicators.find((i) => i.observed_date === "2026-07-13");
    expect(cloudyDay?.vegetation_status).toBe("no_data");
    expect(cloudyDay?.ndvi_range).toBeNull();

    // Expected exactly 3 alerts (no duplicates!)
    expect(replay.alertsCreated.map((a) => a.event_type)).toEqual([
      "dry_spell",
      "vegetation_drop",
      "heavy_rain",
    ]);
    expect(replay.suppressed.some((s) => s.reason === "cooldown_dedupe")).toBe(true);

    // Every alert has voice audio in farmer's language and can be explained via Explain ("Why this alert?")
    for (const alert of replay.alertsCreated) {
      expect(alert.payload.voice_audio_path).toBeTruthy();

      const expRes = await handleApiRequest(
        new Request(`http://127.0.0.1:4000/api/plots/${plotId}/explain`, {
          method: "POST",
          headers: { "Content-Type": "application/json", cookie },
          body: JSON.stringify({
            question: "Why this alert?",
            language: "am",
            withAudio: true,
            alertId: alert.id,
          }),
        })
      );
      expect(expRes.status).toBe(200);
      const exp = (await expRes.json()) as {
        assistantMessage: { text: string; audio_path: string | null };
      };
      expect(exp.assistantMessage.text).toContain("WATCH-");
      expect(exp.assistantMessage.audio_path).toBeTruthy();
    }

    // 3. Test muting heavy_rain prevents future heavy_rain alerts
    const muteRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plotId}/watch`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ muted_alert_types: ["heavy_rain"] }),
      })
    );
    expect(muteRes.status).toBe(200);

    const mutedReplayRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plotId}/watch`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          mode: "replay",
          language: "en",
          days: [
            {
              observedDate: "2026-07-25",
              weather: { past_7d_rain_mm: 110, max_daily_rain_mm: 50, dry_days_streak: 0 },
              satellite: { status: "ok", ndvi_range: [0.4, 0.5], greenness_cue: "moderate" },
              peerMedianNdvi: 0.45,
            },
          ],
        }),
      })
    );
    const mutedReplay = (await mutedReplayRes.json()) as {
      alertsCreated: unknown[];
      suppressed: Array<{ alert_type: string; reason: string }>;
    };
    expect(mutedReplay.alertsCreated).toHaveLength(0);
    expect(mutedReplay.suppressed).toContainEqual({
      observedDate: "2026-07-25",
      alert_type: "heavy_rain",
      reason: "muted_by_user",
    });
  });
});
