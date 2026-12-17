import { describe, expect, it } from "vitest";
import { generateSeasonPlan } from "../../src/agronomy/rules-engine";
import {
  resolveEffectiveLastCrop,
  summarizePlotHarvests,
} from "../../src/analytics/harvest-analytics";
import { createLlmProvider } from "../../src/providers";
import { serializeExplainContext } from "../../src/providers/llm/types";
import type { HarvestRecord, Plot, SoilSnapshot } from "../../src/types";

const basePlot: Plot = {
  id: "plot-h1",
  owner_id: "user-1",
  farmer_id: "farmer-1",
  name: "Lume Home Plot",
  geometry: { type: "Point", coordinates: [39.12, 8.58] },
  area_ha: 0.5,
  last_crop: "Chickpea",
  inputs_used: "Compost",
  problems: "",
  created_at: "2026-01-01T00:00:00.000Z",
};

const sampleSnapshot: SoilSnapshot = {
  id: "snap-h1",
  owner_id: "user-1",
  plot_id: "plot-h1",
  source: "mock",
  depth: "0-20cm",
  properties: {
    ph: { value: 6.3, unit: "pH", uncertainty: 0.3, confidence: "medium" },
    organic_carbon: { value: 16.0, unit: "g/kg", uncertainty: 2.0, confidence: "medium" },
    texture: { value: "Clay Loam", unit: "USDA class", uncertainty: "derived", confidence: "medium" },
  },
  photo_cues: null,
  fetched_at: "2026-05-01T00:00:00.000Z",
};

const sampleHarvests: HarvestRecord[] = [
  {
    id: "h-2025",
    owner_id: "user-1",
    plot_id: "plot-h1",
    season: "Meher",
    year: 2025,
    crop: "tef",
    yield_quintal: 6,
    total_cost_etb: 8000,
    price_etb_per_quintal: 6000,
    estimated_yield_quintal: 5,
    created_at: "2025-12-01T00:00:00.000Z",
  },
  {
    id: "h-2026-belg",
    owner_id: "user-1",
    plot_id: "plot-h1",
    season: "Belg",
    year: 2026,
    crop: "maize",
    yield_quintal: 10,
    total_cost_etb: 9000,
    price_etb_per_quintal: 3200,
    estimated_yield_quintal: 11,
    created_at: "2026-08-15T00:00:00.000Z",
  },
];

describe("Plot-first memory & harvest-informed analytics", () => {
  it("computes empty summary cleanly when no harvests are recorded", () => {
    const empty = summarizePlotHarvests(basePlot, []);
    expect(empty.record_count).toBe(0);
    expect(empty.latest_crop).toBeNull();
    expect(empty.latest_harvest).toBeNull();
    expect(empty.averages.avg_yield_q_per_ha).toBeNull();
    expect(empty.analytics_only_note).toContain("never auto-modified");
  });

  it("summarizes multi-season yield/ha, revenue, net return ETB, and per-crop averages", () => {
    const summary = summarizePlotHarvests(basePlot, sampleHarvests);
    expect(summary.record_count).toBe(2);
    expect(summary.latest_crop).toBe("maize");
    expect(summary.latest_harvest).toEqual({
      season: "Belg",
      year: 2026,
      crop: "maize",
      yield_quintal: 10,
      yield_q_per_ha: 20,
      gross_revenue_etb: 32000,
      net_return_etb: 23000,
      estimated_yield_quintal: 11,
      yield_vs_estimate_q: -1,
    });
    expect(summary.totals).toEqual({
      total_yield_q: 16,
      total_cost_etb: 17000,
      total_revenue_etb: 68000,
      total_net_etb: 51000,
    });
    expect(summary.averages).toEqual({
      avg_yield_q_per_ha: 16,
      avg_net_return_etb: 25500,
    });
    expect(summary.by_crop).toHaveLength(2);
  });

  it("resolves latest remembered crop from harvest records before falling back to plot.last_crop", () => {
    expect(resolveEffectiveLastCrop(basePlot, [])).toBe("Chickpea");
    expect(resolveEffectiveLastCrop(basePlot, sampleHarvests)).toBe("maize");
  });

  it("uses latest harvest crop in season planning rotation check without altering agronomic rules", () => {
    const planWithoutHarvests = generateSeasonPlan({
      plot: basePlot,
      snapshot: sampleSnapshot,
      season: "Meher",
      year: 2026,
      harvests: [],
    });
    const planWithMaizeHarvest = generateSeasonPlan({
      plot: basePlot,
      snapshot: sampleSnapshot,
      season: "Meher",
      year: 2026,
      harvests: sampleHarvests,
    });

    const maizeNoHarvest = planWithoutHarvests.ranked_options.find((o) => o.crop === "maize")!;
    const maizeAfterHarvest = planWithMaizeHarvest.ranked_options.find((o) => o.crop === "maize")!;

    // Score reflects rotation penalty because plot remembers latest harvest was maize
    expect(maizeAfterHarvest.score).toBeLessThan(maizeNoHarvest.score);
    expect(maizeAfterHarvest.recommendations.some((r) => r.rule_id === "SAMPLE-MAZ-04")).toBe(
      true
    );
    // Agronomic rules & validated status remain strictly untouched
    expect(planWithMaizeHarvest.validated).toBe(false);
    expect(planWithMaizeHarvest.rules_version).toBe(planWithoutHarvests.rules_version);
  });

  it("includes harvest analytics in ExplainContext and answers harvest questions in EN/AM/OM", async () => {
    const summary = summarizePlotHarvests(basePlot, sampleHarvests);
    const contextText = serializeExplainContext({
      plot: basePlot,
      snapshot: sampleSnapshot,
      plan: null,
      harvests: sampleHarvests,
      harvestSummary: summary,
      language: "en",
      question: "What did my past harvest show?",
    });
    expect(contextText).toContain("Harvest history (2 season(s))");
    expect(contextText).toContain("23000 ETB");

    const llm = createLlmProvider();
    for (const lang of ["en", "am", "om"] as const) {
      const reply = await llm.explainPlot({
        plot: basePlot,
        snapshot: sampleSnapshot,
        plan: null,
        harvests: sampleHarvests,
        harvestSummary: summary,
        language: lang,
        question: "What did my past harvest show?",
      });
      expect(reply).toContain("23000");
    }
  });
});
