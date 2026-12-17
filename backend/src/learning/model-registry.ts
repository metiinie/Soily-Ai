export const MIN_COMPLETED_SEASONS = 2;
export const MIN_PLOTS_PER_CROP = 30;
export const MIN_HOLDOUT_PLOTS = 10;

export const BASELINE_MODEL_VERSION = "baseline-crop-avg-v1";
export const EXPLAINABLE_MODEL_VERSION = "yield-explainable-v1";
export const PROFIT_MODEL_VERSION = "profit-farmer-history-v1";

export type ModelSwitchMode = "auto" | "baseline";

let currentModelMode: ModelSwitchMode = "auto";

export function getModelSwitchMode(): ModelSwitchMode {
  return currentModelMode;
}

export function setModelSwitchMode(mode: ModelSwitchMode): ModelSwitchMode {
  currentModelMode = mode;
  return currentModelMode;
}

export function resetModelSwitchModeForTest(): void {
  currentModelMode = "auto";
}
