import type {
  HarvestRecord,
  Plot,
  PlotHarvestCropSummary,
  PlotHarvestSummary,
} from "../types";

const ANALYTICS_ONLY_NOTE =
  "Harvest analytics inform plot history and validated feedback only; agronomic rules are never auto-modified from individual plot results.";

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function seasonOrder(season: HarvestRecord["season"]): number {
  // Meher is the main later-year season after Belg in the same calendar year.
  return season === "Meher" ? 2 : 1;
}

/**
 * Sort harvest records newest-first by agricultural year, season (Meher after Belg),
 * and creation timestamp so plot memory stays deterministic.
 */
export function sortHarvestsNewestFirst(harvests: HarvestRecord[]): HarvestRecord[] {
  return [...harvests].sort((a, b) => {
    if (b.year !== a.year) return b.year - a.year;
    const sDiff = seasonOrder(b.season) - seasonOrder(a.season);
    if (sDiff !== 0) return sDiff;
    return b.created_at.localeCompare(a.created_at);
  });
}

/**
 * Return the most recent crop remembered for this plot: prefers the latest recorded
 * harvest crop when available, otherwise falls back to the plot's registered last_crop.
 */
export function resolveEffectiveLastCrop(
  plot: Pick<Plot, "last_crop">,
  harvests: HarvestRecord[] = []
): string {
  const ordered = sortHarvestsNewestFirst(harvests);
  const latestCrop = ordered[0]?.crop?.trim();
  if (latestCrop) return latestCrop;
  return (plot.last_crop || "").trim();
}

/**
 * Summarize a single plot's harvest records into yield, cost, revenue, and net return
 * analytics without modifying any agronomic rules.
 */
export function summarizePlotHarvests(
  plot: Pick<Plot, "area_ha">,
  harvests: HarvestRecord[] = []
): PlotHarvestSummary {
  const areaHa = plot.area_ha > 0 ? plot.area_ha : 1;
  const ordered = sortHarvestsNewestFirst(harvests);

  if (ordered.length === 0) {
    return {
      record_count: 0,
      latest_crop: null,
      latest_harvest: null,
      totals: {
        total_yield_q: 0,
        total_cost_etb: 0,
        total_revenue_etb: 0,
        total_net_etb: 0,
      },
      averages: {
        avg_yield_q_per_ha: null,
        avg_net_return_etb: null,
      },
      by_crop: [],
      analytics_only_note: ANALYTICS_ONLY_NOTE,
    };
  }

  let totalYieldQ = 0;
  let totalCostEtb = 0;
  let totalRevenueEtb = 0;
  let totalNetEtb = 0;

  const cropBuckets = new Map<
    string,
    { display: string; count: number; yieldPerHaSum: number; netSum: number }
  >();

  for (const h of ordered) {
    const revenue = Math.round(h.yield_quintal * h.price_etb_per_quintal);
    const net = Math.round(revenue - h.total_cost_etb);
    const yieldPerHa = h.yield_quintal / areaHa;

    totalYieldQ += h.yield_quintal;
    totalCostEtb += h.total_cost_etb;
    totalRevenueEtb += revenue;
    totalNetEtb += net;

    const cropName = h.crop.trim() || "Unknown";
    const key = cropName.toLowerCase();
    const bucket = cropBuckets.get(key) ?? {
      display: cropName,
      count: 0,
      yieldPerHaSum: 0,
      netSum: 0,
    };
    bucket.count += 1;
    bucket.yieldPerHaSum += yieldPerHa;
    bucket.netSum += net;
    cropBuckets.set(key, bucket);
  }

  const latest = ordered[0];
  const latestRevenue = Math.round(latest.yield_quintal * latest.price_etb_per_quintal);
  const latestNet = Math.round(latestRevenue - latest.total_cost_etb);
  const latestVsEst =
    latest.estimated_yield_quintal !== null
      ? round2(latest.yield_quintal - latest.estimated_yield_quintal)
      : null;

  const byCrop: PlotHarvestCropSummary[] = Array.from(cropBuckets.values()).map((b) => ({
    crop: b.display,
    seasons_count: b.count,
    avg_yield_q_per_ha: round2(b.yieldPerHaSum / b.count),
    avg_net_return_etb: Math.round(b.netSum / b.count),
  }));

  return {
    record_count: ordered.length,
    latest_crop: latest.crop.trim() || null,
    latest_harvest: {
      season: latest.season,
      year: latest.year,
      crop: latest.crop,
      yield_quintal: round2(latest.yield_quintal),
      yield_q_per_ha: round2(latest.yield_quintal / areaHa),
      gross_revenue_etb: latestRevenue,
      net_return_etb: latestNet,
      estimated_yield_quintal: latest.estimated_yield_quintal,
      yield_vs_estimate_q: latestVsEst,
    },
    totals: {
      total_yield_q: round2(totalYieldQ),
      total_cost_etb: Math.round(totalCostEtb),
      total_revenue_etb: Math.round(totalRevenueEtb),
      total_net_etb: Math.round(totalNetEtb),
    },
    averages: {
      avg_yield_q_per_ha: round2(totalYieldQ / areaHa / ordered.length),
      avg_net_return_etb: Math.round(totalNetEtb / ordered.length),
    },
    by_crop: byCrop,
    analytics_only_note: ANALYTICS_ONLY_NOTE,
  };
}
