"use client";

import Link from "next/link";
import { Plus, Wheat } from "lucide-react";
import { useApp } from "@/components/AppContext";
import type {
  HarvestRecord,
  Plot,
  PlotHarvestSummary,
  SeasonProductionRow,
} from "@/lib/types";

interface ArtifactHarvestTabProps {
  plot: Plot;
  harvests: HarvestRecord[];
  harvestSummary: PlotHarvestSummary | null;
  seasonComparison: SeasonProductionRow[];
  onOpenHarvestModal: () => void;
}

export function ArtifactHarvestTab({
  plot,
  harvests,
  harvestSummary,
  seasonComparison,
  onOpenHarvestModal,
}: ArtifactHarvestTabProps) {
  const { dict } = useApp();

  return (
    <div data-testid="harvest-history-timeline" className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2
            className="font-display text-[26px] sm:text-[30px] font-normal leading-tight"
            style={{ color: "var(--text-primary)" }}
          >
            {dict.harvest.historyTitle}
          </h2>
          <p className="text-[13.5px]" style={{ color: "var(--text-secondary)" }}>
            {dict.harvest.analyticsOnlyNote}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenHarvestModal}
          data-testid="open-harvest-modal-btn"
          className="btn-primary inline-flex min-h-[44px] shrink-0 items-center gap-2 px-5 text-[14px]"
        >
          <Plus className="h-4 w-4" />
          <span>Record harvest</span>
        </button>
      </div>

      {/* Large Readable KPI Strip */}
      {harvestSummary && harvestSummary.record_count > 0 && (
        <section data-testid="harvest-analytics-card" className="grid grid-cols-[repeat(auto-fit,minmax(175px,1fr))] gap-3.5">
          <div className="surface-panel p-5 space-y-1">
            <p className="text-[13px]" style={{ color: "var(--text-secondary)" }}>
              {dict.harvest.seasonsRecorded}
            </p>
            <p className="text-[30px] font-semibold tabular-nums leading-tight" style={{ color: "var(--text-primary)" }}>
              {harvestSummary.record_count}
            </p>
          </div>
          <div className="surface-panel p-5 space-y-1">
            <p className="text-[13px]" style={{ color: "var(--text-secondary)" }}>
              {dict.harvest.avgYieldPerHa}
            </p>
            <p className="text-[30px] font-semibold tabular-nums leading-tight" style={{ color: "var(--accent)" }}>
              {harvestSummary.averages.avg_yield_q_per_ha ?? "—"}{" "}
              <span className="text-[15px] font-normal" style={{ color: "var(--text-muted)" }}>
                q/ha
              </span>
            </p>
          </div>
          <div className="surface-panel p-5 space-y-1">
            <p className="text-[13px]" style={{ color: "var(--text-secondary)" }}>
              {dict.harvest.totalNet}
            </p>
            <p className="text-[28px] font-semibold tabular-nums leading-tight" style={{ color: "var(--text-primary)" }}>
              {harvestSummary.totals.total_net_etb.toLocaleString()}{" "}
              <span className="text-[14px] font-normal" style={{ color: "var(--text-muted)" }}>
                ETB
              </span>
            </p>
          </div>
        </section>
      )}

      {/* Roomy Season-over-Season Comparison Table */}
      {seasonComparison.length > 0 && (
        <section className="surface-panel p-5 sm:p-6 space-y-3">
          <h3 className="text-[16px] font-semibold" style={{ color: "var(--text-primary)" }}>
            Season-over-Season Comparison
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[14px] tabular-nums">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[12.5px]" style={{ color: "var(--text-muted)" }}>
                  <th className="py-3 pr-3 font-medium">Season</th>
                  <th className="py-3 px-3 font-medium text-right">Yield (q/ha)</th>
                  <th className="py-3 px-3 font-medium text-right">Total Cost</th>
                  <th className="py-3 pl-3 font-medium text-right">Net Return</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {seasonComparison.map((row) => (
                  <tr key={`${row.year}-${row.season}`}>
                    <td className="py-3 pr-3 font-medium" style={{ color: "var(--text-primary)" }}>
                      {row.year} {row.season}
                    </td>
                    <td className="py-3 px-3 text-right">{row.avg_yield_q_per_ha ?? "—"}</td>
                    <td className="py-3 px-3 text-right">
                      {row.total_cost_etb !== null ? `${row.total_cost_etb.toLocaleString()} ETB` : "—"}
                    </td>
                    <td className="py-3 pl-3 text-right font-semibold" style={{ color: "var(--accent)" }}>
                      {row.net_return_etb !== null ? `${row.net_return_etb.toLocaleString()} ETB` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Harvest Record Cards */}
      {harvests.length === 0 ? (
        <div className="surface-panel p-8 text-center space-y-3">
          <Wheat className="mx-auto h-7 w-7" style={{ color: "var(--text-muted)" }} />
          <p className="text-[14.5px]" style={{ color: "var(--text-secondary)" }}>
            {dict.harvest.noHistory}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {harvests.map((h) => {
            const revenue = Math.round(h.yield_quintal * h.price_etb_per_quintal);
            const net = Math.round(revenue - h.total_cost_etb);
            return (
              <div
                key={h.id}
                data-testid={`harvest-item-${h.id}`}
                className="surface-panel p-5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[16px] font-semibold capitalize" style={{ color: "var(--text-primary)" }}>
                      {h.season} {h.year} · {h.crop}
                    </p>
                    {h.estimated_yield_quintal !== null && (
                      <p className="text-[13px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                        {dict.harvest.actualVsEst}: {h.yield_quintal} q vs {h.estimated_yield_quintal} q
                      </p>
                    )}
                  </div>
                  <span
                    className="rounded-full px-3 py-1 text-[14px] font-semibold tabular-nums"
                    style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
                  >
                    {h.yield_quintal} q
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 border-t border-[var(--border-subtle)] pt-3 text-[13px] tabular-nums">
                  <div>
                    <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>Revenue</p>
                    <p className="font-medium" style={{ color: "var(--text-primary)" }}>
                      {revenue.toLocaleString()} ETB
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>Cost</p>
                    <p className="font-medium" style={{ color: "var(--text-primary)" }}>
                      {h.total_cost_etb.toLocaleString()} ETB
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>Net Profit</p>
                    <p
                      className="font-semibold"
                      style={{ color: net >= 0 ? "var(--accent)" : "var(--danger)" }}
                    >
                      {net.toLocaleString()} ETB
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {plot.farmer_id && (
        <Link
          href={`/farmers/${plot.farmer_id}`}
          data-testid="goto-farmer-report"
          className="inline-block text-[14px] font-medium hover:underline"
          style={{ color: "var(--accent)" }}
        >
          {dict.orgs.farmerReportLink} →
        </Link>
      )}
    </div>
  );
}
