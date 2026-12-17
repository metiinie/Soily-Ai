import type {
  Confidence,
  CropId,
  HarvestRecord,
  Plot,
  PlotIndicator,
  SeasonActivity,
  SoilCalibration,
  SoilSnapshot,
  YieldEstimate,
} from "../types";
import { BASELINE_MODEL_VERSION, EXPLAINABLE_MODEL_VERSION } from "./model-registry";

const FALLBACK_CROP_RANGE_Q_PER_HA: Record<CropId, [number, number]> = {
  tef: [8, 16],
  wheat: [16, 28],
  maize: [20, 38],
  sorghum: [14, 26],
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface YieldFeatureVector {
  ph: number | null;
  organic_carbon: number | null;
  rain_7d_mm: number | null;
  ndvi_mid: number | null;
  activity_count: number;
  soil_confidence: Confidence;
  has_calibration: boolean;
}

export interface FittedYieldWeights {
  crop: string;
  baseline_mean_q_per_ha: number;
  baseline_half_width_q_per_ha: number;
  ph_weight: number;
  oc_weight: number;
  rain_weight: number;
  ndvi_weight: number;
  activity_weight: number;
  residual_std_q_per_ha: number;
}

export function extractYieldFeatures(params: {
  snapshot: SoilSnapshot | null;
  indicator: PlotIndicator | null;
  activities: SeasonActivity[];
  calibrations?: SoilCalibration[];
}): YieldFeatureVector {
  const { snapshot, indicator, activities, calibrations = [] } = params;
  const latestCal = calibrations[0] || null;

  const snapPh =
    typeof snapshot?.properties.ph?.value === "number"
      ? snapshot.properties.ph.value
      : null;
  const snapOc =
    typeof snapshot?.properties.organic_carbon?.value === "number"
      ? snapshot.properties.organic_carbon.value
      : null;

  const ph = latestCal?.ph ?? snapPh;
  const organic_carbon = latestCal?.organic_carbon ?? snapOc;
  const rain_7d_mm = indicator?.rain_7d_mm ?? null;
  // Rule: missing or cloudy NDVI stays null (never guessed)
  const ndvi_mid =
    indicator && indicator.vegetation_status !== "no_data" && indicator.ndvi_range
      ? round2((indicator.ndvi_range[0] + indicator.ndvi_range[1]) / 2)
      : null;

  const activity_count = activities.filter((a) =>
    ["fertilizer", "compost", "weeding", "irrigation"].includes(a.activity_type)
  ).length;

  const soil_confidence: Confidence = latestCal
    ? "high"
    : snapshot?.properties.ph?.confidence || "low";

  return {
    ph,
    organic_carbon,
    rain_7d_mm,
    ndvi_mid,
    activity_count,
    soil_confidence,
    has_calibration: Boolean(latestCal),
  };
}

export function predictBaselineYield(params: {
  crop: CropId;
  area_ha: number;
  cropHarvestRatesQPerHa: number[];
  gateReason?: string;
}): YieldEstimate {
  const area = params.area_ha > 0 ? params.area_ha : 0.25;
  const rates = params.cropHarvestRatesQPerHa.filter((r) => Number.isFinite(r) && r > 0);
  const now = new Date().toISOString();

  let minPerHa: number;
  let maxPerHa: number;
  let confidence: Confidence;
  let reason: string;

  if (rates.length >= 3) {
    const mean = rates.reduce((a, b) => a + b, 0) / rates.length;
    const variance =
      rates.reduce((a, r) => a + (r - mean) ** 2, 0) / Math.max(1, rates.length - 1);
    const std = Math.max(1.5, Math.sqrt(variance));
    minPerHa = Math.max(1, round2(mean - std));
    maxPerHa = round2(mean + std);
    confidence = rates.length >= 15 ? "medium" : "low";
    reason = `Crop-average baseline from ${rates.length} recorded ${params.crop} plot(s): mean ${round2(mean)} q/ha (±${round2(std)} q/ha).`;
  } else {
    const fallback = FALLBACK_CROP_RANGE_Q_PER_HA[params.crop] || [10, 20];
    minPerHa = fallback[0];
    maxPerHa = fallback[1];
    confidence = "low";
    reason = `Generic ${params.crop} reference range (${minPerHa}–${maxPerHa} q/ha) used because fewer than 3 local harvest records exist.`;
  }

  return {
    yield_range_q: [round2(minPerHa * area), round2(maxPerHa * area)],
    yield_range_q_per_ha: [minPerHa, maxPerHa],
    model_version: BASELINE_MODEL_VERSION,
    is_baseline: true,
    estimated_at: now,
    confidence,
    reasons: [reason],
    ...(params.gateReason ? { gate_reason: params.gateReason } : {}),
  };
}

function fitSingleFeatureSlope(pairs: Array<[number, number]>, maxAbsSlope: number): number {
  if (pairs.length < 4) return 0;
  const meanX = pairs.reduce((s, [x]) => s + x, 0) / pairs.length;
  const meanY = pairs.reduce((s, [, y]) => s + y, 0) / pairs.length;
  let num = 0;
  let den = 0;
  for (const [x, y] of pairs) {
    num += (x - meanX) * (y - meanY);
    den += (x - meanX) ** 2;
  }
  if (den <= 1e-6) return 0;
  const raw = num / den;
  return Math.max(-maxAbsSlope, Math.min(maxAbsSlope, round2(raw * 0.6)));
}

export interface TrainingSample {
  plot: Plot;
  harvest: HarvestRecord;
  features: YieldFeatureVector;
}

export function fitExplainableYieldWeights(
  crop: string,
  trainSamples: TrainingSample[]
): FittedYieldWeights {
  const rates = trainSamples.map((s) =>
    s.plot.area_ha > 0 ? s.harvest.yield_quintal / s.plot.area_ha : s.harvest.yield_quintal
  );
  const mean = rates.length > 0 ? rates.reduce((a, b) => a + b, 0) / rates.length : 12;
  const variance =
    rates.length > 1
      ? rates.reduce((a, r) => a + (r - mean) ** 2, 0) / (rates.length - 1)
      : 9;
  const std = Math.max(1.5, Math.sqrt(variance));

  const pairs = (getter: (f: YieldFeatureVector) => number | null) =>
    trainSamples
      .map((s) => {
        const val = getter(s.features);
        const y = s.plot.area_ha > 0 ? s.harvest.yield_quintal / s.plot.area_ha : s.harvest.yield_quintal;
        return val !== null ? ([val, y] as [number, number]) : null;
      })
      .filter((x): x is [number, number] => x !== null);

  // Fit bounded interpretable slopes per physical indicator around neutral reference points
  const ph_weight = fitSingleFeatureSlope(pairs((f) => f.ph), 2.0);
  const oc_weight = fitSingleFeatureSlope(pairs((f) => f.organic_carbon), 0.35);
  const rain_weight = fitSingleFeatureSlope(pairs((f) => f.rain_7d_mm), 0.12);
  const ndvi_weight = fitSingleFeatureSlope(pairs((f) => f.ndvi_mid), 16.0);
  const activity_weight = fitSingleFeatureSlope(
    trainSamples.map((s) => [
      s.features.activity_count,
      s.plot.area_ha > 0 ? s.harvest.yield_quintal / s.plot.area_ha : s.harvest.yield_quintal,
    ]),
    1.5
  );

  const weights: FittedYieldWeights = {
    crop,
    baseline_mean_q_per_ha: round2(mean),
    baseline_half_width_q_per_ha: round2(std),
    ph_weight,
    oc_weight,
    rain_weight,
    ndvi_weight,
    activity_weight,
    residual_std_q_per_ha: round2(std),
  };

  if (trainSamples.length > 2) {
    const sqErr = trainSamples.reduce((sum, s) => {
      const actual =
        s.plot.area_ha > 0 ? s.harvest.yield_quintal / s.plot.area_ha : s.harvest.yield_quintal;
      const pred = scoreWithWeights(weights, s.features).midpoint_q_per_ha;
      return sum + (actual - pred) ** 2;
    }, 0);
    weights.residual_std_q_per_ha = Math.max(
      1.2,
      round2(Math.sqrt(sqErr / Math.max(1, trainSamples.length - 1)))
    );
  }

  return weights;
}

export function scoreWithWeights(
  weights: FittedYieldWeights,
  features: YieldFeatureVector
): { midpoint_q_per_ha: number; reasons: string[]; missingCount: number } {
  let pred = weights.baseline_mean_q_per_ha;
  const reasons: string[] = [];
  let missingCount = 0;

  if (features.ph !== null) {
    const delta = round2((features.ph - 6.2) * weights.ph_weight);
    pred += delta;
    reasons.push(
      `Soil pH ${features.ph}${features.has_calibration ? " (calibrated)" : ""} (${delta >= 0 ? "+" : ""}${delta} q/ha)`
    );
  } else {
    missingCount += 1;
  }

  if (features.organic_carbon !== null) {
    const delta = round2((features.organic_carbon - 15) * weights.oc_weight);
    pred += delta;
    reasons.push(
      `Organic carbon ${features.organic_carbon} g/kg (${delta >= 0 ? "+" : ""}${delta} q/ha)`
    );
  } else {
    missingCount += 1;
  }

  if (features.ndvi_mid !== null) {
    const delta = round2((features.ndvi_mid - 0.42) * weights.ndvi_weight);
    pred += delta;
    reasons.push(
      `Satellite NDVI ${features.ndvi_mid} (${delta >= 0 ? "+" : ""}${delta} q/ha)`
    );
  } else {
    missingCount += 1;
    reasons.push("Satellite NDVI missing/cloudy (range widened for uncertainty)");
  }

  if (features.rain_7d_mm !== null) {
    const delta = round2((features.rain_7d_mm - 28) * weights.rain_weight);
    pred += delta;
    reasons.push(
      `7-day rainfall ${features.rain_7d_mm} mm (${delta >= 0 ? "+" : ""}${delta} q/ha)`
    );
  } else {
    missingCount += 1;
  }

  const actDelta = round2((features.activity_count - 1) * weights.activity_weight);
  pred += actDelta;
  reasons.push(
    `${features.activity_count} input/management activity log(s) (${actDelta >= 0 ? "+" : ""}${actDelta} q/ha)`
  );

  return {
    midpoint_q_per_ha: Math.max(2, round2(pred)),
    reasons,
    missingCount,
  };
}

export function predictExplainableYield(params: {
  area_ha: number;
  features: YieldFeatureVector;
  weights: FittedYieldWeights;
}): YieldEstimate {
  const area = params.area_ha > 0 ? params.area_ha : 0.25;
  const { midpoint_q_per_ha, reasons, missingCount } = scoreWithWeights(
    params.weights,
    params.features
  );
  const uncertaintyMultiplier = 1 + missingCount * 0.15;
  const halfWidth = round2(params.weights.residual_std_q_per_ha * uncertaintyMultiplier);
  const minPerHa = Math.max(1, round2(midpoint_q_per_ha - halfWidth));
  const maxPerHa = round2(midpoint_q_per_ha + halfWidth);

  const confidence: Confidence =
    missingCount === 0 && params.features.soil_confidence !== "low"
      ? "high"
      : missingCount <= 1
        ? "medium"
        : "low";

  return {
    yield_range_q: [round2(minPerHa * area), round2(maxPerHa * area)],
    yield_range_q_per_ha: [minPerHa, maxPerHa],
    model_version: EXPLAINABLE_MODEL_VERSION,
    is_baseline: false,
    estimated_at: new Date().toISOString(),
    confidence,
    reasons: reasons.slice(0, 4),
  };
}
