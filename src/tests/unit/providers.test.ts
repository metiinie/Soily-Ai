import { describe, expect, it, afterEach } from "vitest";
import { calculatePolygonAreaHa } from "@/lib/geo";
import {
  createLlmProvider,
  createSoilProvider,
  createSpeechProvider,
  createVisionProvider,
} from "@/lib/providers";
import { deriveConfidence } from "@/lib/providers/soil/types";
import { sanitizePhotoCues } from "@/lib/providers/vision/types";

describe("Providers & domain helpers", () => {
  const origEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...origEnv };
  });

  it("derives low / medium / high confidence from uncertainty", () => {
    expect(deriveConfidence(0.2, 6.2, "ph")).toBe("high");
    expect(deriveConfidence(0.5, 6.2, "ph")).toBe("medium");
    expect(deriveConfidence(1.1, 6.2, "ph")).toBe("low");
    expect(deriveConfidence(null, 6.2, "ph")).toBe("low");
  });

  it("mock soil provider returns top 20cm properties with confidence levels", async () => {
    process.env.SOIL_PROVIDER = "mock";
    const soil = createSoilProvider();
    const res = await soil.getSoilSnapshot(8.75, 38.9833);

    expect(res.depth).toBe("0-20cm");
    expect(res.properties.ph).toBeDefined();
    expect(res.properties.organic_carbon).toBeDefined();
    expect(res.properties.texture).toBeDefined();
    expect(["low", "medium", "high"]).toContain(res.properties.ph?.confidence);
  });

  it("speech provider hides configuration when SPEECH_PROVIDER=none and returns WAV when mock", async () => {
    process.env.SPEECH_PROVIDER = "none";
    expect(createSpeechProvider().isConfigured()).toBe(false);

    process.env.SPEECH_PROVIDER = "mock";
    const mockSpeech = createSpeechProvider();
    expect(mockSpeech.isConfigured()).toBe(true);
    const tts = await mockSpeech.synthesize("Selam", "am");
    expect(tts.mimeType).toBe("audio/wav");
    expect(tts.audio.subarray(0, 4).toString("ascii")).toBe("RIFF");
  });

  it("vision provider strips any numeric nutrient guesses and always marks indicative: true", async () => {
    const sanitized = sanitizePhotoCues({
      colour: "Soil pH 6.5 and 20 mg/kg phosphorus",
      surface_condition: "Crumbly",
      erosion_signs: "None",
      confidence: "high",
    });
    expect(sanitized.indicative).toBe(true);
    expect(sanitized.colour).toBe("Dark brown");

    const vision = createVisionProvider();
    const cues = await vision.analyzeSoilPhoto(Buffer.from([1, 2, 3, 4]), "image/jpeg");
    expect(cues.indicative).toBe(true);
  });

  it("mock LLM explains grounded in plot data and declines out-of-scope questions", async () => {
    const llm = createLlmProvider();
    const answer = await llm.explainPlot({
      plot: {
        id: "p1",
        owner_id: "u1",
        farmer_id: "f1",
        name: "Demo Plot",
        geometry: { type: "Point", coordinates: [38.9, 8.7] },
        area_ha: 0.5,
        last_crop: "Tef",
        inputs_used: "",
        problems: "",
        created_at: "",
      },
      snapshot: {
        id: "s1",
        owner_id: "u1",
        plot_id: "p1",
        source: "mock",
        depth: "0-20cm",
        properties: {
          ph: { value: 6.1, unit: "pH", uncertainty: 0.4, confidence: "medium" },
        },
        photo_cues: null,
        fetched_at: "",
      },
      plan: null,
      language: "en",
      question: "What will the rain forecast be next week?",
    });
    expect(answer.toLowerCase()).toContain("development agent");
  });

  it("calculates polygon area in hectares", () => {
    // ~100m x 100m square near equator (~1 ha)
    const d = 0.0009;
    const ha = calculatePolygonAreaHa([
      [38.0, 9.0],
      [38.0 + d, 9.0],
      [38.0 + d, 9.0 + d],
      [38.0, 9.0 + d],
      [38.0, 9.0],
    ]);
    expect(ha).toBeGreaterThan(0.8);
    expect(ha).toBeLessThan(1.2);
  });
});
