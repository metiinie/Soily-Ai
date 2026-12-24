import { execFileSync } from "child_process";
import {
  createLlmProvider,
  createSoilProvider,
  createSpeechProvider,
} from "../dist/providers/index.js";
import { getProviderTelemetryReport } from "../dist/monitoring/telemetry.js";
import { detectAudioFormat, convertAudioToWavIfNeeded } from "../dist/providers/speech/audio-convert.js";

function checkFfmpeg() {
  try {
    const out = execFileSync("ffmpeg", ["-version"], { encoding: "utf-8", timeout: 3000 });
    return { installed: true, version: out.split("\n")[0]?.trim() || "unknown" };
  } catch {
    return { installed: false, version: null };
  }
}

// Proposed non-pilot provider test coordinates (Ada'a, Lume, Bako, Debre Berhan)
const TEST_COORDS = [
  { label: "Ada'a (proposed test)", lat: 8.75, lon: 38.9833 },
  { label: "Lume (proposed test)", lat: 8.6, lon: 39.0 },
  { label: "Bako (proposed test)", lat: 9.1244, lon: 37.0583 },
  { label: "Debre Berhan (proposed test)", lat: 9.6795, lon: 39.5326 },
];

const envSummary = {
  soil_provider: process.env.SOIL_PROVIDER || "mock",
  soil_fallback: process.env.SOIL_FALLBACK || "soilgrids",
  speech_provider: process.env.SPEECH_PROVIDER || "mock",
  llm_provider: process.env.LLM_PROVIDER || "mock",
  live_credentials_configured: {
    isdasoil: Boolean(process.env.ISDA_USERNAME && process.env.ISDA_PASSWORD),
    addis: Boolean(process.env.ADDIS_API_KEY),
    openai: Boolean(process.env.OPENAI_API_KEY),
  },
};

const ffmpeg = checkFfmpeg();

const audioFormatChecks = {
  webm_detected: detectAudioFormat("audio/webm;codecs=opus"),
  mp4_detected: detectAudioFormat("audio/mp4"),
  wav_passthrough: (await convertAudioToWavIfNeeded(Buffer.from([1, 2, 3, 4]), "audio/webm"))
    .converted,
};

const soilResults = [];
const soilProvider = createSoilProvider();
for (const pt of TEST_COORDS) {
  const t0 = Date.now();
  try {
    const snap = await soilProvider.getSoilSnapshot(pt.lat, pt.lon);
    soilResults.push({
      site: pt.label,
      ok: true,
      latency_ms: Date.now() - t0,
      source: snap.source,
      depth: snap.depth,
      ph: snap.properties.ph?.value ?? null,
      ph_confidence: snap.properties.ph?.confidence ?? null,
    });
  } catch (err) {
    soilResults.push({
      site: pt.label,
      ok: false,
      latency_ms: Date.now() - t0,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

const speechProvider = createSpeechProvider();
const speechResults = [];
for (const lang of ["en", "am", "om"]) {
  const t0 = Date.now();
  try {
    const tts = await speechProvider.synthesize("Sample check", lang);
    speechResults.push({
      language: lang,
      ok: true,
      provider: tts.provider,
      latency_ms: Date.now() - t0,
      bytes: tts.audio.length,
    });
  } catch (err) {
    speechResults.push({
      language: lang,
      ok: false,
      latency_ms: Date.now() - t0,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

const llmProvider = createLlmProvider();
const llmResults = [];
for (const lang of ["en", "am", "om"]) {
  const t0 = Date.now();
  try {
    const text = await llmProvider.explainPlot({
      plot: {
        id: "prov01-smoke-plot",
        owner_id: "prov01",
        farmer_id: "prov01",
        name: "Smoke Test Plot",
        geometry: { type: "Point", coordinates: [38.9833, 8.75] },
        area_ha: 0.5,
        last_crop: "tef",
        inputs_used: "NPS",
        problems: "",
        created_at: new Date().toISOString(),
      },
      snapshot: {
        id: "prov01-snap",
        owner_id: "prov01",
        plot_id: "prov01-smoke-plot",
        source: soilResults[0]?.source || "mock",
        depth: "0-20cm",
        properties: {
          ph: { value: 6.4, unit: "pH", uncertainty: 0.35, confidence: "high" },
        },
        photo_cues: null,
        fetched_at: new Date().toISOString(),
      },
      plan: null,
      language: lang,
      question: "What does my soil result mean?",
    });
    llmResults.push({
      language: lang,
      ok: text.length > 0,
      provider: llmProvider.name,
      latency_ms: Date.now() - t0,
      reply_chars: text.length,
    });
  } catch (err) {
    llmResults.push({
      language: lang,
      ok: false,
      latency_ms: Date.now() - t0,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

console.log(
  JSON.stringify(
    {
      event: "prov01_smoke.completed",
      checked_at: new Date().toISOString(),
      env: envSummary,
      ffmpeg,
      audioFormatChecks,
      soilResults,
      speechResults,
      llmResults,
      telemetry: getProviderTelemetryReport(),
    },
    null,
    2
  )
);
