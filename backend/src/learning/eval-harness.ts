import type {
  CropId,
  HarvestRecord,
  Plot,
  PlotIndicator,
  SeasonActivity,
  SoilCalibration,
  SoilSnapshot,
  YieldEstimate,
} from "../types";
import {
  BASELINE_MODEL_VERSION,
  EXPLAINABLE_MODEL_VERSION,
  getModelSwitchMode,
  MIN_COMPLETED_SEASONS,
  MIN_HOLDOUT_PLOTS,
  MIN_PLOTS_PER_CROP,
} from "./model-registry";
import {
  extractYieldFeatures,
  fitExplainableYieldWeights,
  predictBaselineYield,
  predictExplainableYield,
  scoreWithWeights,
  type TrainingSample,
} from "./yield-model";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface LearningDatasetInput {
  plots: Plot[];
  harvests: HarvestRecord[];
  snapshots: SoilSnapshot[];
  indicators: PlotIndicator[];
  activities: SeasonActivity[];
  calibrations: SoilCalibration[];
}

export interface CropEvaluationReport {
  crop: string;
  seasons_count: number;
  plots_count: number;
  train_n: number;
  holdout_n: number;
  gate_met: boolean;
  gate_reasons: string[];
  baseline_model_version: string;
  baseline_mae_q_per_ha: number | null;
  baseline_rmse_q_per_ha: number | null;
  baseline_coverage_pct: number | null;
  explainable_model_version: string;
  model_mae_q_per_ha: number | null;
  model_rmse_q_per_ha: number | null;
  model_coverage_pct: number | null;
  beats_baseline: boolean;
  eligible_to_ship: boolean;
}

export interface EvaluationSummary {
  evaluated_at: string;
  active_mode: "auto" | "baseline";
  minimum_gate: {
    min_seasons: number;
    min_plots_per_crop: number;
    min_holdout_plots: number;
  };
  by_crop: CropEvaluationReport[];
}

function buildSamplesForCrop(
  dataset: LearningDatasetInput,
  cropFilter?: string
): TrainingSample[] {
  const plotMap = new Map(dataset.plots.map((p) => [p.id, p]));
  const snapByPlot = new Map<string, SoilSnapshot>();
  for (const s of dataset.snapshots) {
    if (!snapByPlot.has(s.plot_id)) snapByPlot.set(s.plot_id, s);
  }
  const indByPlot = new Map<string, PlotIndicator>();
  for (const i of dataset.indicators) {
    if (!indByPlot.has(i.plot_id)) indByPlot.set(i.plot_id, i);
  }
  const actByPlot = new Map<string, SeasonActivity[]>();
  for (const a of dataset.activities) {
    const arr = actByPlot.get(a.plot_id) ?? [];
    arr.push(a);
    actByPlot.set(a.plot_id, arr);
  }
  const calByPlot = new Map<string, SoilCalibration[]>();
  for (const c of dataset.calibrations) {
    const arr = calByPlot.get(c.plot_id) ?? [];
    arr.push(c);
    calByPlot.set(c.plot_id, arr);
  }

  const samples: TrainingSample[] = [];
  for (const h of dataset.harvests) {
    if (cropFilter && h.crop.trim().toLowerCase() !== cropFilter.toLowerCase()) continue;
    const plot = plotMap.get(h.plot_id);
    if (!plot) continue;
    samples.push({
      plot,
      harvest: h,
      features: extractYieldFeatures({
        snapshot: snapByPlot.get(plot.id) || null,
        indicator: indByPlot.get(plot.id) || null,
        activities: actByPlot.get(plot.id) || [],
        calibrations: calByPlot.get(plot.id) || [],
      }),
    });
  }
  return samples;
}

function splitHoldoutPlots(samples: TrainingSample[], explicitHoldoutIds?: Set<string>) {
  const uniquePlotIds = Array.from(new Set(samples.map((s) => s.plot.id))).sort();
  const holdoutSet =
    explicitHoldoutIds ??
    new Set(uniquePlotIds.filter((_, idx) => idx % 3 === 0));

  const train = samples.filter((s) => !holdoutSet.has(s.plot.id));
  const holdout = samples.filter((s) => holdoutSet.has(s.plot.id));
  return { train, holdout, holdoutPlotCount: holdoutSet.size };
}

export function evaluateYieldModels(
  dataset: LearningDatasetInput,
  options?: { holdoutPlotIds?: string[] }
): EvaluationSummary {
  const explicitHoldout = options?.holdoutPlotIds
    ? new Set(options.holdoutPlotIds)
    : undefined;
  const crops = Array.from(
    new Set(dataset.harvests.map((h) => h.crop.trim().toLowerCase()).filter(Boolean))
  );

  const by_crop: CropEvaluationReport[] = [];

  for (const crop of crops) {
    const samples = buildSamplesForCrop(dataset, crop);
    const seasonsSet = new Set(samples.map((s) => `${s.harvest.year}-${s.harvest.season}`));
    const plotsSet = new Set(samples.map((s) => s.plot.id));
    const { train, holdout, holdoutPlotCount } = splitHoldoutPlots(samples, explicitHoldout);

    const gateReasons: string[] = [];
    if (seasonsSet.size < MIN_COMPLETED_SEASONS) {
      gateReasons.push(
        `Completed seasons: ${seasonsSet.size}/${MIN_COMPLETED_SEASONS} required`
      );
    }
    if (plotsSet.size < MIN_PLOTS_PER_CROP) {
      gateReasons.push(`Harvested plots: ${plotsSet.size}/${MIN_PLOTS_PER_CROP} required`);
    }
    if (holdoutPlotCount < MIN_HOLDOUT_PLOTS) {
      gateReasons.push(
        `Held-out plots: ${holdoutPlotCount}/${MIN_HOLDOUT_PLOTS} required`
      );
    }

    const gate_met = gateReasons.length === 0;

    if (train.length === 0 || holdout.length === 0) {
      by_crop.push({
        crop,
        seasons_count: seasonsSet.size,
        plots_count: plotsSet.size,
        train_n: train.length,
        holdout_n: holdout.length,
        gate_met,
        gate_reasons: gateReasons,
        baseline_model_version: BASELINE_MODEL_VERSION,
        baseline_mae_q_per_ha: null,
        baseline_rmse_q_per_ha: null,
        baseline_coverage_pct: null,
        explainable_model_version: EXPLAINABLE_MODEL_VERSION,
        model_mae_q_per_ha: null,
        model_rmse_q_per_ha: null,
        model_coverage_pct: null,
        beats_baseline: false,
        eligible_to_ship: false,
      });
      continue;
    }

    const trainRates = train.map((s) =>
      s.plot.area_ha > 0 ? s.harvest.yield_quintal / s.plot.area_ha : s.harvest.yield_quintal
    );
    const baselineMean = trainRates.reduce((a, b) => a + b, 0) / trainRates.length;
    const baselineStd = Math.max(
      1.5,
      Math.sqrt(
        trainRates.reduce((a, r) => a + (r - baselineMean) ** 2, 0) /
          Math.max(1, trainRates.length - 1)
      )
    );

    const weights = fitExplainableYieldWeights(crop, train);

    let bAbsSum = 0;
    let bSqSum = 0;
    let bInRange = 0;
    let mAbsSum = 0;
    let mSqSum = 0;
    let mInRange = 0;

    for (const h of holdout) {
      const actual =
        h.plot.area_ha > 0 ? h.harvest.yield_quintal / h.plot.area_ha : h.harvest.yield_quintal;

      const bErr = actual - baselineMean;
      bAbsSum += Math.abs(bErr);
      bSqSum += bErr ** 2;
      if (actual >= baselineMean - baselineStd && actual <= baselineMean + baselineStd) {
        bInRange += 1;
      }

      const mPred = scoreWithWeights(weights, h.features).midpoint_q_per_ha;
      const mHalf = weights.residual_std_q_per_ha;
      const mErr = actual - mPred;
      mAbsSum += Math.abs(mErr);
      mSqSum += mErr ** 2;
      if (actual >= mPred - mHalf && actual <= mPred + mHalf) {
        mInRange += 1;
      }
    }

    const baselineMae = round2(bAbsSum / holdout.length);
    const baselineRmse = round2(Math.sqrt(bSqSum / holdout.length));
    const baselineCov = round2((bInRange / holdout.length) * 100);

    const modelMae = round2(mAbsSum / holdout.length);
    const modelRmse = round2(Math.sqrt(mSqSum / holdout.length));
    const modelCov = round2((mInRange / holdout.length) * 100);

    const beats_baseline = modelMae < baselineMae && modelRmse <= baselineRmse;
    const eligible_to_ship = gate_met && beats_baseline;

    by_crop.push({
      crop,
      seasons_count: seasonsSet.size,
      plots_count: plotsSet.size,
      train_n: train.length,
      holdout_n: holdout.length,
      gate_met,
      gate_reasons: gateReasons,
      baseline_model_version: BASELINE_MODEL_VERSION,
      baseline_mae_q_per_ha: baselineMae,
      baseline_rmse_q_per_ha: baselineRmse,
      baseline_coverage_pct: baselineCov,
      explainable_model_version: EXPLAINABLE_MODEL_VERSION,
      model_mae_q_per_ha: modelMae,
      model_rmse_q_per_ha: modelRmse,
      model_coverage_pct: modelCov,
      beats_baseline,
      eligible_to_ship,
    });
  }

  return {
    evaluated_at: new Date().toISOString(),
    active_mode: getModelSwitchMode(),
    minimum_gate: {
      min_seasons: MIN_COMPLETED_SEASONS,
      min_plots_per_crop: MIN_PLOTS_PER_CROP,
      min_holdout_plots: MIN_HOLDOUT_PLOTS,
    },
    by_crop,
  };
}

export function selectActiveYieldEstimate(params: {
  crop: CropId;
  plot: Plot;
  snapshot: SoilSnapshot | null;
  indicator: PlotIndicator | null;
  activities: SeasonActivity[];
  calibrations: SoilCalibration[];
  dataset: LearningDatasetInput;
}): { estimate: YieldEstimate; evaluation: CropEvaluationReport | null } {
  const evalSummary = evaluateYieldModels(params.dataset);
  const cropReport =
    evalSummary.by_crop.find((c) => c.crop === params.crop.toLowerCase()) || null;
  const mode = getModelSwitchMode();

  const cropSamples = buildSamplesForCrop(params.dataset, params.crop);
  const cropRates = cropSamples.map((s) =>
    s.plot.area_ha > 0 ? s.harvest.yield_quintal / s.plot.area_ha : s.harvest.yield_quintal
  );

  if (mode === "baseline") {
    return {
      evaluation: cropReport,
      estimate: predictBaselineYield({
        crop: params.crop,
        area_ha: params.plot.area_ha,
        cropHarvestRatesQPerHa: cropRates,
        gateReason: "Switched to baseline mode by user/admin.",
      }),
    };
  }

  if (!cropReport || !cropReport.eligible_to_ship) {
    const reason = cropReport
      ? cropReport.gate_reasons.length > 0
        ? `Using baseline (${cropReport.gate_reasons.join("; ")})`
        : "Using baseline (explainable model did not beat baseline on held-out plots)."
      : `Using baseline (0/${MIN_COMPLETED_SEASONS} completed seasons, 0/${MIN_PLOTS_PER_CROP} plots for ${params.crop}).`;

    return {
      evaluation: cropReport,
      estimate: predictBaselineYield({
        crop: params.crop,
        area_ha: params.plot.area_ha,
        cropHarvestRatesQPerHa: cropRates,
        gateReason: reason,
      }),
    };
  }

  const { train } = splitHoldoutPlots(cropSamples);
  const weights = fitExplainableYieldWeights(params.crop, train);
  const features = extractYieldFeatures({
    snapshot: params.snapshot,
    indicator: params.indicator,
    activities: params.activities,
    calibrations: params.calibrations,
  });
  return {
    evaluation: cropReport,
    estimate: predictExplainableYield({
      area_ha: params.plot.area_ha,
      features,
      weights,
    }),
  };
}
