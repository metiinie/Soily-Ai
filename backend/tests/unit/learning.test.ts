import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { generateSeasonPlan } from "../../src/agronomy/rules-engine";
import { SEED_PLOTS, SEED_SNAPSHOTS } from "../../src/data/seed-data";
import {
  evaluateYieldModels,
  selectActiveYieldEstimate,
  type LearningDatasetInput,
} from "../../src/learning/eval-harness";
import {
  BASELINE_MODEL_VERSION,
  EXPLAINABLE_MODEL_VERSION,
  resetModelSwitchModeForTest,
  setModelSwitchMode,
} from "../../src/learning/model-registry";
import { estimateFarmerProfit } from "../../src/learning/profit-model";
import { handleApiRequest } from "../../src/router";
import type {
  HarvestRecord,
  Plot,
  PlotIndicator,
  SeasonActivity,
  SeasonPlan,
  SoilCalibration,
  SoilSnapshot,
} from "../../src/types";

function buildMultiSeasonTefFixture(): LearningDatasetInput {
  const plots: Plot[] = [];
  const snapshots: SoilSnapshot[] = [];
  const indicators: PlotIndicator[] = [];
  const activities: SeasonActivity[] = [];
  const harvests: HarvestRecord[] = [];
  const calibrations: SoilCalibration[] = [];

  for (let i = 0; i < 36; i++) {
    const plotId = `fix-plot-${String(i + 1).padStart(2, "0")}`;
    const areaHa = 0.5 + (i % 3) * 0.25;
    const oc = 12 + (i % 6) * 3.5; // 12 .. 29.5 g/kg
    const ph = 5.4 + (i % 5) * 0.35; // 5.4 .. 6.8
    const ndvi = 0.45 + (i % 4) * 0.08;
    const rain = 14 + (i % 5) * 7;
    const hasFert = i % 2 === 0;

    plots.push({
      id: plotId,
      owner_id: "u-fixture",
      farmer_id: `f-${i}`,
      name: `Fixture Plot ${i + 1}`,
      geometry: { type: "Point", coordinates: [38.9, 8.75] },
      area_ha: areaHa,
      last_crop: "tef",
      inputs_used: hasFert ? "NPS + Urea" : "None",
      problems: "",
      created_at: "2024-05-01T00:00:00.000Z",
    });

    snapshots.push({
      id: `snap-${plotId}`,
      owner_id: "u-fixture",
      plot_id: plotId,
      source: "mock",
      depth: "0-20cm",
      properties: {
        ph: { value: ph, unit: "pH", confidence: "medium" },
        organic_carbon: { value: oc, unit: "g/kg", confidence: "medium" },
      },
      photo_cues: null,
      fetched_at: "2024-05-02T00:00:00.000Z",
    });

    indicators.push({
      id: `ind-${plotId}`,
      owner_id: "u-fixture",
      plot_id: plotId,
      observed_date: "2025-08-15",
      crop_stage: "vegetative",
      rainfall_7d_mm: rain,
      rainfall_anomaly_mm: rain - 28,
      ndvi,
      ndvi_status: "ok",
      peer_median_ndvi: 0.56,
      confidence: "medium",
      source: "mock",
      created_at: "2025-08-15T00:00:00.000Z",
    });

    if (hasFert) {
      activities.push({
        id: `act-${plotId}`,
        owner_id: "u-fixture",
        plot_id: plotId,
        season: "Meher",
        year: 2025,
        crop: "tef",
        planting_date: "2025-07-10",
        activity_type: "fertilizer",
        input_type: "NPS",
        amount: "50 kg",
        activity_date: "2025-07-12",
        notes: "",
        voice_path: null,
        created_at: "2025-07-12T00:00:00.000Z",
      });
    }

    // Two completed seasons (2024 & 2025 Meher) where soil + NDVI + rain + fertilizer clearly drive yield
    const signalQPerHa =
      10 +
      (oc - 15) * 0.28 +
      (ndvi - 0.5) * 14 +
      (rain - 20) * 0.08 +
      (hasFert ? 2.4 : 0) -
      (ph < 5.7 ? 1.5 : 0);

    for (const year of [2024, 2025]) {
      const seasonNoise = year === 2024 ? -0.25 : 0.25;
      const yieldQ = Math.round((signalQPerHa + seasonNoise) * areaHa * 100) / 100;
      harvests.push({
        id: `harv-${plotId}-${year}`,
        owner_id: "u-fixture",
        plot_id: plotId,
        season: "Meher",
        year,
        crop: "tef",
        yield_quintal: yieldQ,
        total_cost_etb: Math.round(areaHa * 7000),
        price_etb_per_quintal: 5800,
        estimated_yield_quintal: null,
        created_at: `${year}-12-01T00:00:00.000Z`,
      });
    }
  }

  return { plots, harvests, snapshots, indicators, activities, calibrations };
}

describe("Phase 5 Honest Learning with Uncertainty", () => {
  const origEnv = { ...process.env };
  let tmpDataDir = "";

  beforeAll(async () => {
    tmpDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-learning-"));
    process.env.SOILY_DATA_DIR = tmpDataDir;
  });

  beforeEach(() => {
    resetModelSwitchModeForTest();
  });

  afterAll(async () => {
    resetModelSwitchModeForTest();
    process.env = { ...origEnv };
    if (tmpDataDir) await fs.rm(tmpDataDir, { recursive: true, force: true });
  });

  it("keeps live seeded plots on baseline until minimum seasons/plots gate is met, logs every prediction, links harvests, and stores soil calibrations", async () => {
    const loginRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "farmer@soily.demo", password: "demo-password" }),
      })
    );
    expect(loginRes.status).toBe(200);
    const cookie = (loginRes.headers.get("set-cookie") || "").split(";")[0];

    // 1. Evaluation harness reports gate not met on 1-season / 5-plot seed data
    const evalRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/learning/evaluation", {
        headers: { cookie },
      })
    );
    expect(evalRes.status).toBe(200);
    const evalData = (await evalRes.json()) as {
      minimum_gate: { min_seasons: number; min_plots_per_crop: number; min_holdout_plots: number };
      by_crop: Array<{ crop: string; gate_met: boolean; eligible_to_ship: boolean }>;
    };
    expect(evalData.minimum_gate).toEqual({
      min_seasons: 2,
      min_plots_per_crop: 30,
      min_holdout_plots: 10,
    });
    const tefEval = evalData.by_crop.find((c) => c.crop === "tef");
    expect(tefEval?.gate_met).toBe(false);
    expect(tefEval?.eligible_to_ship).toBe(false);

    // 2. Unvalidated sample rules withhold numeric yield & profit estimates in plan endpoint
    const plotId = SEED_PLOTS[0].id;
    const samplePlanRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plotId}/plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ season: "Meher", year: 2026, language: "en" }),
      })
    );
    expect(samplePlanRes.status).toBe(201);
    const samplePlanJson = (await samplePlanRes.json()) as {
      plan: SeasonPlan;
      prediction: unknown;
      yield_withheld_reason: string | null;
    };
    expect(samplePlanJson.plan.validated).toBe(false);
    expect(samplePlanJson.plan.yield_estimate).toBeNull();
    expect(samplePlanJson.plan.profit_estimate).toBeNull();
    expect(samplePlanJson.prediction).toBeNull();
    expect(samplePlanJson.yield_withheld_reason).toBe("rules_unvalidated_sample_mode");

    // 2b. Validated rules allow baseline yield/profit estimates & prediction logging
    const rulesTmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-val-rules-"));
    const rulesFile = path.join(rulesTmpDir, "validated_rules.json");
    await fs.writeFile(
      rulesFile,
      JSON.stringify({
        rules_version: "2026.1-hafas",
        validated: true,
        source_system: "HaFAS",
        source_note: "Validated test rules for learning harness integration verification.",
        geography: "Ethiopia / Amhara & Oromia",
        seasons: ["Meher", "Belg"],
        approved_by: "EIAR Test Reviewer",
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
              preferred_textures: ["Clay", "Clay Loam", "Vertisol", "Loam"],
              oc_min_g_kg: 10,
            },
            rules: [
              {
                rule_id: "HAFAS-TEF-01",
                status: "VALIDATED",
                condition: "always",
                text: "Validated HaFAS tef seedbed guidance.",
                reason_template: "Soil pH {ph} on {area_ha} ha.",
              },
            ],
          },
        ],
      }),
      "utf-8"
    );
    const prevRulesPath = process.env.SOILY_RULES_PATH;
    process.env.SOILY_RULES_PATH = rulesFile;

    let planJson: {
      plan: SeasonPlan;
      prediction: { id: string; model_version: string; yield_range_q: [number, number] };
    };
    try {
      const planRes = await handleApiRequest(
        new Request(`http://127.0.0.1:4000/api/plots/${plotId}/plan`, {
          method: "POST",
          headers: { "Content-Type": "application/json", cookie },
          body: JSON.stringify({ season: "Meher", year: 2026, language: "en" }),
        })
      );
      expect(planRes.status).toBe(201);
      planJson = (await planRes.json()) as {
        plan: SeasonPlan;
        prediction: { id: string; model_version: string; yield_range_q: [number, number] };
      };
      expect(planJson.plan.yield_estimate?.model_version).toBe(BASELINE_MODEL_VERSION);
      expect(planJson.plan.yield_estimate?.is_baseline).toBe(true);
      expect(planJson.plan.yield_estimate?.yield_range_q[1]).toBeGreaterThanOrEqual(
        planJson.plan.yield_estimate!.yield_range_q[0]
      );
      expect(planJson.plan.profit_estimate?.profit_range_etb).not.toBeNull();
      expect(planJson.plan.history_summary?.last_season_outcome).not.toBeNull();
      expect(planJson.prediction.model_version).toBe(BASELINE_MODEL_VERSION);
    } finally {
      if (prevRulesPath === undefined) delete process.env.SOILY_RULES_PATH;
      else process.env.SOILY_RULES_PATH = prevRulesPath;
      await fs.rm(rulesTmpDir, { recursive: true, force: true });
    }

    // 3. Re-generating next season plan flags recommendations tried before
    const secondPlanRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plotId}/plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ season: "Meher", year: 2026, language: "en" }),
      })
    );
    expect(secondPlanRes.status).toBe(201);

    // 4. Recording harvest links the 2026 Meher prediction log to the actual harvest
    const harvRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plotId}/harvest`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          season: "Meher",
          year: 2026,
          crop: planJson.plan.crop,
          yield_quintal: 8.5,
          total_cost_etb: 6000,
          price_etb_per_quintal: 5900,
        }),
      })
    );
    expect(harvRes.status).toBe(201);

    const predRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plotId}/predictions`, {
        headers: { cookie },
      })
    );
    expect(predRes.status).toBe(200);
    const predData = (await predRes.json()) as {
      predictions: Array<{ year: number; actual_yield_q: number | null; actual_harvest_id: string | null }>;
    };
    const linked = predData.predictions.find((p) => p.year === 2026);
    expect(linked?.actual_yield_q).toBe(8.5);
    expect(linked?.actual_harvest_id).toBeTruthy();

    // 5. Soil calibration compares lab result vs snapshot estimate and persists labelled data
    const calRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plotId}/calibration`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          source_type: "lab",
          ph: 6.5,
          organic_carbon: 24.0,
          notes: "EIAR soil lab sample",
        }),
      })
    );
    expect(calRes.status).toBe(201);
    const calJson = (await calRes.json()) as {
      calibration: SoilCalibration;
    };
    expect(calJson.calibration.comparison_deltas.ph.measured).toBe(6.5);
    expect(calJson.calibration.comparison_deltas.ph.provider_estimate).not.toBeNull();
    expect(calJson.calibration.comparison_deltas.ph.delta).toBeTypeOf("number");
  });

  it("evaluates hold-out plots on a 2-season 36-plot fixture, promotes explainable model when it beats baseline, and allows switching back to baseline", () => {
    const dataset = buildMultiSeasonTefFixture();
    const summary = evaluateYieldModels(dataset);
    const tef = summary.by_crop.find((c) => c.crop === "tef");

    expect(tef).toBeDefined();
    expect(tef!.seasons_count).toBeGreaterThanOrEqual(2);
    expect(tef!.plots_count).toBe(36);
    expect(tef!.holdout_n).toBeGreaterThanOrEqual(10);
    expect(tef!.gate_met).toBe(true);
    expect(tef!.model_mae_q_per_ha!).toBeLessThan(tef!.baseline_mae_q_per_ha!);
    expect(tef!.beats_baseline).toBe(true);
    expect(tef!.eligible_to_ship).toBe(true);

    // Auto mode selects explainable model with range and top reasons
    const samplePlot = dataset.plots[0];
    const autoPick = selectActiveYieldEstimate({
      crop: "tef",
      plot: samplePlot,
      snapshot: dataset.snapshots[0],
      indicator: dataset.indicators[0],
      activities: dataset.activities.filter((a) => a.plot_id === samplePlot.id),
      calibrations: [],
      dataset,
    });
    expect(autoPick.estimate.model_version).toBe(EXPLAINABLE_MODEL_VERSION);
    expect(autoPick.estimate.is_baseline).toBe(false);
    expect(autoPick.estimate.reasons.length).toBeGreaterThan(0);
    expect(autoPick.estimate.yield_range_q[0]).toBeLessThanOrEqual(
      autoPick.estimate.yield_range_q[1]
    );

    // Switch back to baseline mode
    setModelSwitchMode("baseline");
    const forcedBaseline = selectActiveYieldEstimate({
      crop: "tef",
      plot: samplePlot,
      snapshot: dataset.snapshots[0],
      indicator: dataset.indicators[0],
      activities: [],
      calibrations: [],
      dataset,
    });
    expect(forcedBaseline.estimate.model_version).toBe(BASELINE_MODEL_VERSION);
    expect(forcedBaseline.estimate.is_baseline).toBe(true);
  });

  it("computes profit range only from farmer history and flags past rule outcomes in rules engine without modifying rules", () => {
    const plot = SEED_PLOTS[0];
    const snapshot = SEED_SNAPSHOTS[0];

    const emptyProfit = estimateFarmerProfit({
      plot,
      yieldEstimate: {
        yield_range_q: [5, 7],
        yield_range_q_per_ha: [10, 14],
        model_version: BASELINE_MODEL_VERSION,
        is_baseline: true,
        estimated_at: new Date().toISOString(),
        confidence: "low",
        reasons: ["Crop baseline"],
      },
      farmerHarvests: [],
    });
    expect(emptyProfit.profit_range_etb).toBeNull();
    expect(emptyProfit.history_seasons_count).toBe(0);

    const priorPlan = generateSeasonPlan({
      plot,
      snapshot,
      season: "Meher",
      year: 2025,
      language: "en",
    });

    const pastHarvest: HarvestRecord = {
      id: "h-2025",
      owner_id: plot.owner_id,
      plot_id: plot.id,
      season: "Meher",
      year: 2025,
      crop: "Lentil",
      yield_quintal: 8.2,
      total_cost_etb: 5400,
      price_etb_per_quintal: 5800,
      estimated_yield_quintal: null,
      created_at: "2025-12-01T00:00:00.000Z",
    };

    const nextPlan = generateSeasonPlan({
      plot,
      snapshot,
      season: "Meher",
      year: 2026,
      language: "en",
      harvests: [pastHarvest],
      pastPlans: [
        {
          id: "p-2025",
          owner_id: plot.owner_id,
          plot_id: plot.id,
          season: "Meher",
          year: 2025,
          crop: priorPlan.crop,
          ranked_options: priorPlan.ranked_options,
          recommendations: priorPlan.recommendations,
          rules_version: priorPlan.rules_version,
          validated: priorPlan.validated,
          created_at: "2025-07-01T00:00:00.000Z",
        },
      ],
    });

    expect(nextPlan.history_summary.last_season_outcome?.yield_quintal).toBe(8.2);
    expect(nextPlan.history_summary.tried_rules_count).toBeGreaterThan(0);
    expect(nextPlan.recommendations.some((r) => Boolean(r.previous_outcome))).toBe(true);
  });
});
