import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  generateSeasonPlan,
  getRulesMetadata,
  loadAgronomyRules,
} from "../../src/agronomy/rules-engine";
import type { Plot, SoilSnapshot } from "../../src/types";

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
  it("reads data/agronomy_rules.json and marks sample rules as unvalidated with zero invented fertilizer numbers", () => {
    const meta = getRulesMetadata();
    expect(meta.validated).toBe(false);
    expect(meta.source_system).toBe("SAMPLE");
    expect(meta.rules_version).toContain("sample");

    const rules = loadAgronomyRules();
    for (const crop of rules.crops) {
      for (const r of crop.rules) {
        expect(r.fertilizer_package).toBeUndefined();
      }
    }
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
    expect(plan.source_system).toBe("SAMPLE");
    const cropIds = plan.ranked_options.map((o) => o.crop).sort();
    expect(cropIds).toEqual(["maize", "sorghum", "tef", "wheat"]);

    expect(plan.recommendations.length).toBeGreaterThan(0);
    for (const rec of plan.recommendations) {
      expect(rec.rule_id).toMatch(/^SAMPLE-/);
      expect(rec.reason.length).toBeGreaterThan(5);
    }

    const allReasons = plan.ranked_options
      .flatMap((o) => o.recommendations)
      .map((r) => r.reason)
      .join(" ");
    expect(allReasons).toContain("5.1");
    expect(allReasons).toContain("11.2");
  });

  it("handles missing soil snapshot gracefully with low confidence", () => {
    const plan = generateSeasonPlan({
      plot: samplePlot,
      snapshot: null,
      season: "Belg",
      year: 2026,
      language: "en",
    });
    expect(plan.ranked_options).toHaveLength(4);
    expect(plan.recommendations[0].reason).toContain("unavailable");
  });

  it("loads a validated HaFAS rules file and scales sourced fertilizer rates by plot area", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-hafas-"));
    const rulesPath = path.join(tmpDir, "agronomy_rules.json");
    try {
      await fs.writeFile(
        rulesPath,
        JSON.stringify({
          rules_version: "2026.1-hafas",
          validated: true,
          source_system: "HaFAS",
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
                preferred_textures: ["Clay Loam", "Clay"],
                oc_min_g_kg: 10,
              },
              rules: [
                {
                  rule_id: "HAFAS-TEF-01",
                  status: "VALIDATED",
                  condition: "always",
                  text: "Apply HaFAS recommended NPS and split Urea.",
                  reason_template: "pH {ph} ({ph_conf} confidence) on {area_ha} ha.",
                  fertilizer_package: [
                    { product: "NPS", rate_kg_per_ha: 100, timing: "At sowing" },
                    { product: "Urea", rate_kg_per_ha: 50, timing: "Tillering" },
                  ],
                },
              ],
            },
          ],
        }),
        "utf-8"
      );

      const plan = generateSeasonPlan({
        plot: samplePlot, // 0.75 ha
        snapshot: acidicSnapshot,
        season: "Meher",
        year: 2026,
        rulesPath,
      });

      expect(plan.validated).toBe(true);
      expect(plan.source_system).toBe("HaFAS");
      expect(plan.recommendations[0].rule_id).toBe("HAFAS-TEF-01");
      expect(plan.recommendations[0].fertilizer_package).toEqual([
        { product: "NPS", rate_kg_per_ha: 100, plot_total_kg: 75, timing: "At sowing" },
        { product: "Urea", rate_kg_per_ha: 50, plot_total_kg: 37.5, timing: "Tillering" },
      ]);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("rejects malformed rules files via Zod schema validation", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-bad-rules-"));
    const badPath = path.join(tmpDir, "bad.json");
    try {
      await fs.writeFile(badPath, JSON.stringify({ validated: "yes", crops: [] }), "utf-8");
      expect(() => loadAgronomyRules(badPath)).toThrow();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
