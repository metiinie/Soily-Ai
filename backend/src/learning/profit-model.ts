import type {
  HarvestRecord,
  Plot,
  ProfitEstimate,
  YieldEstimate,
} from "../types";
import { PROFIT_MODEL_VERSION } from "./model-registry";

export function estimateFarmerProfit(params: {
  plot: Pick<Plot, "area_ha">;
  yieldEstimate: YieldEstimate;
  farmerHarvests: HarvestRecord[];
  plotsById?: Map<string, Plot>;
}): ProfitEstimate {
  const { plot, yieldEstimate, farmerHarvests, plotsById } = params;
  const now = new Date().toISOString();
  const validRecords = farmerHarvests.filter((h) => h.price_etb_per_quintal > 0);

  if (validRecords.length === 0) {
    return {
      profit_range_etb: null,
      revenue_range_etb: null,
      cost_range_etb: null,
      history_seasons_count: 0,
      model_version: PROFIT_MODEL_VERSION,
      estimated_at: now,
      confidence: "low",
      note: "No prior farmer harvest price/cost history — cannot estimate profit without guessing.",
    };
  }

  const prices = validRecords.map((h) => h.price_etb_per_quintal);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);

  const area = plot.area_ha > 0 ? plot.area_ha : 0.25;
  const scaledCosts = validRecords.map((h) => {
    const hPlot = plotsById?.get(h.plot_id);
    const hArea = hPlot && hPlot.area_ha > 0 ? hPlot.area_ha : area;
    return Math.round((h.total_cost_etb / hArea) * area);
  });
  const minCost = Math.min(...scaledCosts);
  const maxCost = Math.max(...scaledCosts);

  const [yMin, yMax] = yieldEstimate.yield_range_q;
  const revMin = Math.round(yMin * minPrice);
  const revMax = Math.round(yMax * maxPrice);

  const profitMin = Math.round(revMin - maxCost);
  const profitMax = Math.round(revMax - minCost);

  return {
    profit_range_etb: [profitMin, profitMax],
    revenue_range_etb: [revMin, revMax],
    cost_range_etb: [minCost, maxCost],
    history_seasons_count: validRecords.length,
    model_version: PROFIT_MODEL_VERSION,
    estimated_at: now,
    confidence: validRecords.length >= 3 ? "medium" : "low",
    note: `Based strictly on ${validRecords.length} past harvest record(s) from this farmer.`,
  };
}
