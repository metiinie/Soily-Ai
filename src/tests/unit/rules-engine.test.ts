import { describe, expect, it } from "vitest";
import { generateSeasonPlan, getRulesMetadata } from "@/lib/agronomy/rules-engine";
import type { Plot, SoilSnapshot } from "@/lib/types";

const samplePlot: Plot = {
  id: "plot-1",
  owner_id: "user-1",
  farmer_id: "farmer-1",
  name: "Test Highland Plot",
  geometry: { type: "Point", coordinates: [39.53, 9.68] },
  area_ha: 0.75,
  last_crop: "Maize",
  inputs_used: "NPS",
  problems: "Acidic upper ridge",
  created_at: new Date().toISOString(),
};

const acidicSnapshot: SoilSnapshot = {
  id: "snap-1",
  owner_id: "user-1",
  plot_id: "plot-1",
  source: "mock",
  depth: "0-20cm",
  properties: {
    ph: { value: 5.1, unit: "pH", uncertainty: 0.5, confidence: "medium" },
    organic_carbon: { value: 11.2, unit: "g/kg", uncertainty: 4.1, confidence: "low" },
    texture: { value: "Clay Loam", unit: "USDA class", uncertainty: "derived", confidence: "medium" },
  },
  photo_cues: {
    indicative: true,
    colour: "Reddish brown",
    surface_condition: "Slightly crusted",
    erosion_signs: "Mild sheet wash",
    confidence: "low",
  },
  fetched_at: new Date().toISOString(),
};

describe("Agronomy rules engine", () => {
  it("reads data/agronomy_rules.json and marks sample rules as unvalidated", () => {
    const meta = getRulesMetadata();
    expect(meta.validated).toBe(false);
    expect(meta.rules_version).toContain("sample");
  });

  it("ranks all four target crops (wheat, maize, tef, sorghum) and cites plot values + rule_id", () => {
    const plan = generateSeasonPlan({
      plot: samplePlot,
      snapshot: acidicSnapshot,
      season: "Meher",
      year: 2026,
      language: "en",
    });

    expect(plan.validated).toBe(false);
    const cropIds = plan.ranked_options.map((o) => o.crop).sort();
    expect(cropIds).toEqual(["maize", "sorghum", "tef", "wheat"]);

    expect(plan.recommendations.length).toBeGreaterThan(0);
    for (const rec of plan.recommendations) {
      expect(rec.rule_id).toMatch(/^SAMPLE-/);
      expect(rec.reason.length).toBeGreaterThan(5);
    }

    // Acidic pH 5.1 should trigger an acidic_ph rule and low OC 11.2 should trigger low_oc
    const allReasons = plan.ranked_options
      .flatMap((o) => o.recommendations)
      .map((r) => r.reason)
      .join(" ");
    expect(allReasons).toContain("5.1");
    expect(allReasons).toContain("11.2");
  });
});
