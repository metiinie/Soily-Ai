import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  assertValidAgronomyRules,
  generateSeasonPlan,
  getRulesMetadata,
  loadAgronomyRules,
} from "../../src/agronomy/rules-engine";
import { assertValidCropCalendar } from "../../src/watch/calendar-engine";
import { assertValidAlertRules } from "../../src/watch/watch-engine";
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
          source_note: "Validated by EIAR & MoA Soil Fertility Directorate for Amhara/Oromia tef.",
          geography: "Ethiopia / Amhara & Oromia",
          seasons: ["Meher", "Belg"],
          approved_by: "EIAR Soil Fertility Directorate",
          approval_date: "2026-06-01",
          expires_at: "2028-12-31",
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

  it("rejects malformed rules files and false validated=true metadata across rules, calendar, and alerts", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-bad-rules-"));
    const badPath = path.join(tmpDir, "bad.json");
    const missingNotePath = path.join(tmpDir, "missing-note.json");
    const sampleCalPath = path.join(tmpDir, "bad-cal.json");
    const sampleAlertPath = path.join(tmpDir, "bad-alert.json");
    try {
      await fs.writeFile(badPath, JSON.stringify({ validated: "yes", crops: [] }), "utf-8");
      expect(() => loadAgronomyRules(badPath)).toThrow();

      await fs.writeFile(
        missingNotePath,
        JSON.stringify({
          rules_version: "2026.1-sample",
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
      expect(() => assertValidAgronomyRules(missingNotePath)).toThrow(/sample|source_note/i);

      await fs.writeFile(
        sampleCalPath,
        JSON.stringify({
          calendar_version: "0.1.0-sample",
          validated: true,
          source_system: "SAMPLE",
          crops: [
            {
              crop: "tef",
              status: "SAMPLE",
              total_days: 115,
              stages: [
                {
                  stage_id: "s1",
                  day_from: 0,
                  day_to: 20,
                  label: { en: "S1", am: "S1", om: "S1" },
                  next_action: { en: "A1", am: "A1", om: "A1" },
                  normal_rain_7d_mm_range: [10, 40],
                  normal_ndvi_range: [0.2, 0.4],
                },
              ],
            },
          ],
        }),
        "utf-8"
      );
      expect(() => assertValidCropCalendar(sampleCalPath)).toThrow();

      await fs.writeFile(
        sampleAlertPath,
        JSON.stringify({
          rules_version: "0.1.0-sample",
          validated: true,
          source_system: "SAMPLE",
          limits: { max_alerts_per_plot_per_day: 2, max_alerts_per_plot_per_week: 3 },
          rules: [
            {
              rule_id: "W1",
              alert_type: "dry_spell",
              status: "SAMPLE",
              condition: "dry_spell",
              title: { en: "T", am: "T", om: "T" },
              message_template: { en: "M", am: "M", om: "M" },
            },
          ],
        }),
        "utf-8"
      );
      expect(() => assertValidAlertRules(sampleAlertPath)).toThrow();

      // Missing geography / seasons / approved_by / expires_at rejected when validated=true
      const missingMetaPath = path.join(tmpDir, "missing-meta.json");
      await fs.writeFile(
        missingMetaPath,
        JSON.stringify({
          rules_version: "2026.1-hafas",
          validated: true,
          source_system: "HaFAS",
          source_note: "Valid length reviewer note for metadata check.",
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
                  rule_id: "H1",
                  status: "VALIDATED",
                  condition: "always",
                  text: "Follow approved HaFAS package.",
                  reason_template: "Soil pH {ph}",
                },
              ],
            },
          ],
        }),
        "utf-8"
      );
      expect(() => assertValidAgronomyRules(missingMetaPath)).toThrow(/geography|seasons|approved_by/i);

      // Expired rule package or placeholder/unsupported unit rejected when validated=true
      const expiredOrBadUnitPath = path.join(tmpDir, "expired-bad-unit.json");
      await fs.writeFile(
        expiredOrBadUnitPath,
        JSON.stringify({
          rules_version: "2025.1-hafas",
          validated: true,
          source_system: "HaFAS",
          source_note: "Historical package now past expiry window.",
          geography: "Oromia / Lume",
          seasons: ["Meher"],
          approved_by: "EIAR Reviewer",
          approval_date: "2024-01-01",
          expires_at: "2024-12-31",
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
                  rule_id: "H2",
                  status: "VALIDATED",
                  condition: "always",
                  text: "TBD dose for local field.",
                  reason_template: "Soil pH {ph}",
                  fertilizer_package: [
                    { product: "NPS", rate_kg_per_ha: 100, unit: "lb/acre", timing: "At sowing" },
                  ],
                },
              ],
            },
          ],
        }),
        "utf-8"
      );
      expect(() => assertValidAgronomyRules(expiredOrBadUnitPath)).toThrow(/expired|unit|placeholder/i);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
