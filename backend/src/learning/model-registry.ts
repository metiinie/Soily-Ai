import { getSystemState, setSystemState } from "../data/sqlite-repo";

export const MIN_COMPLETED_SEASONS = 2;
export const MIN_PLOTS_PER_CROP = 30;
export const MIN_HOLDOUT_PLOTS = 10;

export const BASELINE_MODEL_VERSION = "baseline-crop-avg-v1";
export const EXPLAINABLE_MODEL_VERSION = "yield-explainable-v1";
export const PROFIT_MODEL_VERSION = "profit-farmer-history-v1";

export type ModelSwitchMode = "auto" | "baseline";

const STATE_KEY = "model_switch_mode";

export function getModelSwitchMode(): ModelSwitchMode {
  const persisted = getSystemState(STATE_KEY);
  return persisted === "baseline" ? "baseline" : "auto";
}

export function setModelSwitchMode(mode: ModelSwitchMode): ModelSwitchMode {
  setSystemState(STATE_KEY, mode);
  return mode;
}

export function resetModelSwitchModeForTest(): void {
  setSystemState(STATE_KEY, "auto");
}
