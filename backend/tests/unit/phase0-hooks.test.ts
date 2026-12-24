import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createLlmProvider,
  createMessagingProvider,
  createSatelliteProvider,
  createSoilProvider,
  createSpeechProvider,
  createVisionProvider,
  createWeatherProvider,
} from "../../src/providers";
import { handleApiRequest } from "../../src/router";

describe("Phase 0 completeness: 7 providers, location/soil->plan->explain updates, and plot_events hook", () => {
  const origEnv = { ...process.env };
  let tmpDataDir = "";

  beforeAll(async () => {
    tmpDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-phase0-hooks-"));
    process.env.SOILY_DATA_DIR = tmpDataDir;
  });

  afterAll(async () => {
    process.env = { ...origEnv };
    if (tmpDataDir) await fs.rm(tmpDataDir, { recursive: true, force: true });
  });

  it("instantiates all 7 external service providers (soil, speech, llm, vision, weather, satellite, messaging) on mocks with no keys", async () => {
    const soil = await createSoilProvider().getSoilSnapshot(9.03, 38.74);
    const tts = await createSpeechProvider().synthesize("Selam", "am");
    const llm = await createLlmProvider().explainPlot({
      plot: {
        id: "p1",
        owner_id: "u1",
        farmer_id: "f1",
        name: "Mock Plot",
        geometry: { type: "Point", coordinates: [38.74, 9.03] },
        area_ha: 0.5,
        last_crop: "Tef",
        inputs_used: "",
        problems: "",
        created_at: "",
      },
      snapshot: null,
      plan: null,
      language: "en",
      question: "Why?",
    });
    const vision = await createVisionProvider().analyzeSoilPhoto(Buffer.from([1, 2]), "image/jpeg");
    const weather = await createWeatherProvider().getForecast(9.03, 38.74, "2026-12-17");
    const satellite = await createSatelliteProvider().getVegetationCue(9.03, 38.74, "2026-12-17");
    const messaging = await createMessagingProvider().send({
      recipient: "+251900000000",
      body: "Test alert",
      language: "en",
      channel: "sms",
    });

    expect(soil.depth).toBe("0-20cm");
    expect(tts.mimeType).toBe("audio/wav");
    expect(llm.length).toBeGreaterThan(10);
    expect(vision.indicative).toBe(true);
    expect(weather.confidence).toBe("low");
    expect(weather.next_7d_rain_mm_range).toHaveLength(2);
    expect(satellite.status === "ok" || satellite.status === "no_data").toBe(true);
    if (satellite.status === "ok") {
      expect(satellite.ndvi_range).toHaveLength(2);
    } else {
      expect(satellite.ndvi_range).toBeNull();
    }
    expect(messaging.status).toBe("sent");
  });

  it("changing a plot's location updates its soil snapshot, season plan, and explanation, and plot_events enforces RLS", async () => {
    const loginRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "farmer@soily.demo", password: "demo-password" }),
      })
    );
    const cookie = (loginRes.headers.get("set-cookie") || "").split(";")[0];

    // Create a plot at location A
    const createRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/plots", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          new_farmer: {
            name: "Abebe Bikila",
            village_or_woreda: "Ada'a",
            consent: true,
          },
          name: "Location Shift Plot",
          geometry: { type: "Point", coordinates: [38.98, 8.75] },
          area_ha: 0.6,
          last_crop: "Chickpea",
          inputs_used: "Compost",
          problems: "",
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const { plot } = (await createRes.json()) as { plot: { id: string } };

    // Snapshot, Plan, Explain at location A
    const snapARes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plot.id}/snapshot`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ force: true }),
      })
    );
    const { snapshot: snapA } = (await snapARes.json()) as {
      snapshot: { properties: { ph?: { value: number } } };
    };

    const planARes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plot.id}/plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ season: "Meher", year: 2026, language: "en" }),
      })
    );
    const { plan: planA } = (await planARes.json()) as {
      plan: { recommendations: Array<{ reason: string }> };
    };

    const expARes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plot.id}/explain`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ question: "Why this crop?", language: "en", withAudio: false }),
      })
    );
    const { assistantMessage: msgA } = (await expARes.json()) as {
      assistantMessage: { text: string };
    };

    // Change plot location to coordinates B (distinct soil properties from MockSoilProvider)
    const patchRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plot.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          geometry: { type: "Point", coordinates: [37.45, 11.59] },
        }),
      })
    );
    expect(patchRes.status).toBe(200);

    // Re-fetch soil snapshot, regenerate plan, and ask again
    const snapBRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plot.id}/snapshot`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ force: true }),
      })
    );
    const { snapshot: snapB } = (await snapBRes.json()) as {
      snapshot: { properties: { ph?: { value: number } } };
    };
    expect(snapB.properties.ph?.value).not.toBe(snapA.properties.ph?.value);

    const planBRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plot.id}/plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ season: "Meher", year: 2026, language: "en" }),
      })
    );
    const { plan: planB } = (await planBRes.json()) as {
      plan: { recommendations: Array<{ reason: string }> };
    };
    expect(planB.recommendations[0].reason).not.toBe(planA.recommendations[0].reason);

    const expBRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plot.id}/explain`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ question: "Why this crop?", language: "en", withAudio: false }),
      })
    );
    const { assistantMessage: msgB } = (await expBRes.json()) as {
      assistantMessage: { text: string };
    };
    expect(msgB.text).not.toBe(msgA.text);

    // Verify plot_events hook + RLS isolation
    const evtRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plot.id}/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          event_type: "alert",
          title: "Future alert hook test",
          message: "Sample alert stored on plot_events.",
          source: "weather",
        }),
      })
    );
    expect(evtRes.status).toBe(201);

    const detailRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plot.id}`, { headers: { cookie } })
    );
    const detailJson = (await detailRes.json()) as { events: Array<{ title: string }> };
    expect(detailJson.events).toHaveLength(1);
    expect(detailJson.events[0].title).toBe("Future alert hook test");

    // Agent user cannot read farmer's plot events (RLS)
    const agentLogin = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "agent@soily.demo", password: "demo-password" }),
      })
    );
    const agentCookie = (agentLogin.headers.get("set-cookie") || "").split(";")[0];
    const rlsRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plot.id}/events`, {
        headers: { cookie: agentCookie },
      })
    );
    expect(rlsRes.status).toBe(404);
  });
});
