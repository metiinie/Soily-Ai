import type {
  HarvestRecord,
  Organization,
  OrgMemberRole,
  Plot,
  Season,
} from "../types";

export const MIN_ORG_GROUP_SIZE = 5;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function seasonRank(s: Season): number {
  return s === "Meher" ? 2 : 1;
}

export interface CropGroupAnalytics {
  crop: string;
  n: number; // number of plots in this crop group
  total_area_ha: number;
  n_harvested_plots: number;
  harvest_completion_rate_pct: number;
  total_yield_q: number | null;
  avg_yield_q_per_ha: number | null;
  n_with_estimates: number;
  avg_estimated_q_per_ha: number | null;
  avg_actual_with_est_q_per_ha: number | null;
  yield_vs_est_delta_q_per_ha: number | null;
  cost_per_quintal_etb: number | null;
  cost_per_ha_etb: number | null;
  revenue_per_quintal_etb: number | null;
  revenue_per_ha_etb: number | null;
}

export interface SeasonProductionRow {
  year: number;
  season: Season;
  n: number; // total visible plots
  n_harvests: number;
  n_harvested_plots: number;
  harvest_completion_rate_pct: number;
  total_area_ha: number;
  harvested_area_ha: number | null;
  total_yield_q: number | null;
  avg_yield_q_per_ha: number | null;
  n_with_estimates: number;
  avg_estimated_q_per_ha: number | null;
  total_cost_etb: number | null;
  total_revenue_etb: number | null;
  net_return_etb: number | null;
  cost_per_quintal_etb: number | null;
  revenue_per_quintal_etb: number | null;
}

export interface OrgDashboardResult {
  organization: Organization;
  my_role: OrgMemberRole;
  filter: { season: Season | "ALL"; year: number | "ALL" };
  min_group_size: number;
  overview: {
    n: number;
    total_area_ha: number;
    n_harvested_plots: number;
    harvest_completion_rate_pct: number | null;
    total_yield_q: number | null;
    n_with_estimates: number;
    avg_estimated_q_per_ha: number | null;
    avg_actual_with_est_q_per_ha: number | null;
    cost_per_quintal_etb: number | null;
    cost_per_ha_etb: number | null;
    revenue_per_quintal_etb: number | null;
    revenue_per_ha_etb: number | null;
  };
  crop_groups: CropGroupAnalytics[];
  hidden_small_groups_count: number;
  hidden_small_groups_plots_count: number;
  production_history: SeasonProductionRow[];
}

export function buildSeasonOverSeasonComparison(
  plots: Plot[],
  harvests: HarvestRecord[]
): SeasonProductionRow[] {
  const plotMap = new Map(plots.map((p) => [p.id, p]));
  const totalPlots = plots.length;
  const totalAreaHa = round2(plots.reduce((acc, p) => acc + (p.area_ha > 0 ? p.area_ha : 0), 0));

  const buckets = new Map<string, { year: number; season: Season; items: HarvestRecord[] }>();
  for (const h of harvests) {
    const key = `${h.year}-${h.season}`;
    const b = buckets.get(key) ?? { year: h.year, season: h.season, items: [] };
    b.items.push(h);
    buckets.set(key, b);
  }

  const rows: SeasonProductionRow[] = [];
  for (const b of buckets.values()) {
    const harvestedPlotIds = new Set<string>();
    let harvestedAreaHa = 0;
    let totalYieldQ = 0;
    let totalCost = 0;
    let totalRev = 0;
    let nWithPrice = 0;
    let nWithEst = 0;
    let estYieldSum = 0;
    let estAreaSum = 0;

    for (const h of b.items) {
      const p = plotMap.get(h.plot_id);
      const area = p && p.area_ha > 0 ? p.area_ha : 0;
      if (!harvestedPlotIds.has(h.plot_id)) {
        harvestedPlotIds.add(h.plot_id);
        harvestedAreaHa += area;
      }
      totalYieldQ += h.yield_quintal;
      totalCost += h.total_cost_etb;
      if (h.price_etb_per_quintal > 0) {
        totalRev += h.yield_quintal * h.price_etb_per_quintal;
        nWithPrice += 1;
      }
      if (h.estimated_yield_quintal !== null && area > 0) {
        nWithEst += 1;
        estYieldSum += h.estimated_yield_quintal;
        estAreaSum += area;
      }
    }

    const nHarvested = harvestedPlotIds.size;
    const completion = totalPlots > 0 ? round2((nHarvested / totalPlots) * 100) : 0;

    rows.push({
      year: b.year,
      season: b.season,
      n: totalPlots,
      n_harvests: b.items.length,
      n_harvested_plots: nHarvested,
      harvest_completion_rate_pct: completion,
      total_area_ha: totalAreaHa,
      harvested_area_ha: harvestedAreaHa > 0 ? round2(harvestedAreaHa) : null,
      total_yield_q: b.items.length > 0 ? round2(totalYieldQ) : null,
      avg_yield_q_per_ha: harvestedAreaHa > 0 ? round2(totalYieldQ / harvestedAreaHa) : null,
      n_with_estimates: nWithEst,
      avg_estimated_q_per_ha: nWithEst > 0 && estAreaSum > 0 ? round2(estYieldSum / estAreaSum) : null,
      total_cost_etb: b.items.length > 0 ? Math.round(totalCost) : null,
      total_revenue_etb: nWithPrice > 0 ? Math.round(totalRev) : null,
      net_return_etb: nWithPrice > 0 ? Math.round(totalRev - totalCost) : null,
      cost_per_quintal_etb: totalYieldQ > 0 ? Math.round(totalCost / totalYieldQ) : null,
      revenue_per_quintal_etb:
        nWithPrice > 0 && totalYieldQ > 0 ? Math.round(totalRev / totalYieldQ) : null,
    });
  }

  return rows.sort((a, b) => {
    if (b.year !== a.year) return b.year - a.year;
    return seasonRank(b.season) - seasonRank(a.season);
  });
}

export function computeOrgDashboard(params: {
  organization: Organization;
  myRole: OrgMemberRole;
  plots: Plot[];
  harvests: HarvestRecord[];
  season?: Season | "ALL";
  year?: number | "ALL";
}): OrgDashboardResult {
  const { organization, myRole, plots, harvests, season = "ALL", year = "ALL" } = params;
  const plotMap = new Map(plots.map((p) => [p.id, p]));

  const filteredHarvests = harvests.filter((h) => {
    if (season !== "ALL" && h.season !== season) return false;
    if (year !== "ALL" && h.year !== year) return false;
    return true;
  });

  const n = plots.length;
  const totalAreaHa = round2(plots.reduce((acc, p) => acc + (p.area_ha > 0 ? p.area_ha : 0), 0));

  const harvestedPlotIds = new Set<string>();
  let harvestedAreaHa = 0;
  let totalYieldQ = 0;
  let totalCost = 0;
  let totalRev = 0;
  let nWithPrice = 0;
  let nWithEst = 0;
  let estSumQ = 0;
  let actualForEstSumQ = 0;
  let estAreaSum = 0;

  for (const h of filteredHarvests) {
    const p = plotMap.get(h.plot_id);
    const area = p && p.area_ha > 0 ? p.area_ha : 0;
    if (!harvestedPlotIds.has(h.plot_id)) {
      harvestedPlotIds.add(h.plot_id);
      harvestedAreaHa += area;
    }
    totalYieldQ += h.yield_quintal;
    totalCost += h.total_cost_etb;
    if (h.price_etb_per_quintal > 0) {
      totalRev += h.yield_quintal * h.price_etb_per_quintal;
      nWithPrice += 1;
    }
    if (h.estimated_yield_quintal !== null && area > 0) {
      nWithEst += 1;
      estSumQ += h.estimated_yield_quintal;
      actualForEstSumQ += h.yield_quintal;
      estAreaSum += area;
    }
  }

  // Group plots by primary crop (latest filtered harvest crop if present, else plot.last_crop)
  const latestCropByPlot = new Map<string, string>();
  const harvestsByPlot = new Map<string, HarvestRecord[]>();
  for (const h of filteredHarvests) {
    const arr = harvestsByPlot.get(h.plot_id) ?? [];
    arr.push(h);
    harvestsByPlot.set(h.plot_id, arr);
    if (!latestCropByPlot.has(h.plot_id) && h.crop.trim()) {
      latestCropByPlot.set(h.plot_id, h.crop.trim().toLowerCase());
    }
  }

  const cropBuckets = new Map<string, { display: string; plotIds: Set<string> }>();
  for (const p of plots) {
    const cropRaw = latestCropByPlot.get(p.id) || p.last_crop.trim() || "unrecorded";
    const key = cropRaw.toLowerCase();
    const bucket = cropBuckets.get(key) ?? { display: cropRaw, plotIds: new Set() };
    bucket.plotIds.add(p.id);
    cropBuckets.set(key, bucket);
  }

  const visibleCropGroups: CropGroupAnalytics[] = [];
  let hiddenSmallGroupsCount = 0;
  let hiddenSmallGroupsPlotsCount = 0;

  for (const bucket of cropBuckets.values()) {
    const groupN = bucket.plotIds.size;
    // Rule: hide groups smaller than 5 plots
    if (groupN < MIN_ORG_GROUP_SIZE) {
      hiddenSmallGroupsCount += 1;
      hiddenSmallGroupsPlotsCount += groupN;
      continue;
    }

    let grpArea = 0;
    let grpHarvestedArea = 0;
    const grpHarvestedPlots = new Set<string>();
    let grpYield = 0;
    let grpCost = 0;
    let grpRev = 0;
    let grpWithPrice = 0;
    let grpWithEst = 0;
    let grpEstQ = 0;
    let grpActualForEstQ = 0;
    let grpEstArea = 0;
    let grpHasHarvest = false;

    for (const pid of bucket.plotIds) {
      const p = plotMap.get(pid)!;
      const area = p.area_ha > 0 ? p.area_ha : 0;
      grpArea += area;
      const pHarvests = harvestsByPlot.get(pid) || [];
      if (pHarvests.length > 0) {
        grpHasHarvest = true;
        grpHarvestedPlots.add(pid);
        grpHarvestedArea += area;
      }
      for (const h of pHarvests) {
        grpYield += h.yield_quintal;
        grpCost += h.total_cost_etb;
        if (h.price_etb_per_quintal > 0) {
          grpRev += h.yield_quintal * h.price_etb_per_quintal;
          grpWithPrice += 1;
        }
        if (h.estimated_yield_quintal !== null && area > 0) {
          grpWithEst += 1;
          grpEstQ += h.estimated_yield_quintal;
          grpActualForEstQ += h.yield_quintal;
          grpEstArea += area;
        }
      }
    }

    const avgEst = grpWithEst > 0 && grpEstArea > 0 ? round2(grpEstQ / grpEstArea) : null;
    const avgActEst =
      grpWithEst > 0 && grpEstArea > 0 ? round2(grpActualForEstQ / grpEstArea) : null;

    visibleCropGroups.push({
      crop: bucket.display,
      n: groupN,
      total_area_ha: round2(grpArea),
      n_harvested_plots: grpHarvestedPlots.size,
      harvest_completion_rate_pct: round2((grpHarvestedPlots.size / groupN) * 100),
      total_yield_q: grpHasHarvest ? round2(grpYield) : null,
      avg_yield_q_per_ha: grpHasHarvest && grpHarvestedArea > 0 ? round2(grpYield / grpHarvestedArea) : null,
      n_with_estimates: grpWithEst,
      avg_estimated_q_per_ha: avgEst,
      avg_actual_with_est_q_per_ha: avgActEst,
      yield_vs_est_delta_q_per_ha:
        avgEst !== null && avgActEst !== null ? round2(avgActEst - avgEst) : null,
      cost_per_quintal_etb: grpHasHarvest && grpYield > 0 ? Math.round(grpCost / grpYield) : null,
      cost_per_ha_etb: grpHasHarvest && grpHarvestedArea > 0 ? Math.round(grpCost / grpHarvestedArea) : null,
      revenue_per_quintal_etb:
        grpWithPrice > 0 && grpYield > 0 ? Math.round(grpRev / grpYield) : null,
      revenue_per_ha_etb:
        grpWithPrice > 0 && grpHarvestedArea > 0 ? Math.round(grpRev / grpHarvestedArea) : null,
    });
  }

  visibleCropGroups.sort((a, b) => b.n - a.n);

  return {
    organization,
    my_role: myRole,
    filter: { season, year },
    min_group_size: MIN_ORG_GROUP_SIZE,
    overview: {
      n,
      total_area_ha: totalAreaHa,
      n_harvested_plots: harvestedPlotIds.size,
      harvest_completion_rate_pct: n > 0 ? round2((harvestedPlotIds.size / n) * 100) : null,
      total_yield_q: filteredHarvests.length > 0 ? round2(totalYieldQ) : null,
      n_with_estimates: nWithEst,
      avg_estimated_q_per_ha: nWithEst > 0 && estAreaSum > 0 ? round2(estSumQ / estAreaSum) : null,
      avg_actual_with_est_q_per_ha:
        nWithEst > 0 && estAreaSum > 0 ? round2(actualForEstSumQ / estAreaSum) : null,
      cost_per_quintal_etb:
        filteredHarvests.length > 0 && totalYieldQ > 0 ? Math.round(totalCost / totalYieldQ) : null,
      cost_per_ha_etb:
        filteredHarvests.length > 0 && harvestedAreaHa > 0
          ? Math.round(totalCost / harvestedAreaHa)
          : null,
      revenue_per_quintal_etb:
        nWithPrice > 0 && totalYieldQ > 0 ? Math.round(totalRev / totalYieldQ) : null,
      revenue_per_ha_etb:
        nWithPrice > 0 && harvestedAreaHa > 0 ? Math.round(totalRev / harvestedAreaHa) : null,
    },
    crop_groups: visibleCropGroups,
    hidden_small_groups_count: hiddenSmallGroupsCount,
    hidden_small_groups_plots_count: hiddenSmallGroupsPlotsCount,
    production_history: buildSeasonOverSeasonComparison(plots, harvests),
  };
}
