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
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-medium" style={{ color: "var(--text-primary)" }}>
            {dict.harvest.historyTitle}
          </h3>
          <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
            {dict.harvest.analyticsOnlyNote}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenHarvestModal}
          data-testid="open-harvest-modal-btn"
          className="btn-primary inline-flex h-8.5 shrink-0 items-center gap-1 px-3.5 text-[12px]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Record</span>
        </button>
      </div>

      {harvestSummary && harvestSummary.record_count > 0 && (
        <section data-testid="harvest-analytics-card" className="grid grid-cols-3 gap-2 text-[12px]">
          <div className="surface-subtle p-3">
            <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>
              {dict.harvest.seasonsRecorded}
            </p>
            <p className="mt-0.5 text-[16px] font-medium tabular-nums" style={{ color: "var(--text-primary)" }}>
              {harvestSummary.record_count}
            </p>
          </div>
          <div className="surface-subtle p-3">
            <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>
              {dict.harvest.avgYieldPerHa}
            </p>
            <p className="mt-0.5 text-[16px] font-medium tabular-nums" style={{ color: "var(--accent)" }}>
              {harvestSummary.averages.avg_yield_q_per_ha ?? "—"}
            </p>
          </div>
          <div className="surface-subtle p-3">
            <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>
              {dict.harvest.totalNet}
            </p>
            <p className="mt-0.5 text-[15px] font-medium tabular-nums" style={{ color: "var(--text-primary)" }}>
              {harvestSummary.totals.total_net_etb.toLocaleString()}
            </p>
          </div>
        </section>
      )}

      {seasonComparison.length > 0 && (
        <section className="space-y-2">
          <h4 className="text-[11px] font-medium uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
            Season comparison
          </h4>
          <div className="overflow-x-auto border-y border-[var(--border-subtle)]">
            <table className="w-full text-left text-[11.5px] tabular-nums">
              <thead>
                <tr className="border-b border-[var(--border-subtle)]" style={{ color: "var(--text-muted)" }}>
                  <th className="py-2 pr-2 font-medium">Season</th>
                  <th className="py-2 px-2 font-medium text-right">q/ha</th>
                  <th className="py-2 px-2 font-medium text-right">Cost</th>
                  <th className="py-2 pl-2 font-medium text-right">Net ETB</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {seasonComparison.map((row) => (
                  <tr key={`${row.year}-${row.season}`}>
                    <td className="py-2 pr-2 font-medium" style={{ color: "var(--text-primary)" }}>
                      {row.year} {row.season}
                    </td>
                    <td className="py-2 px-2 text-right">{row.avg_yield_q_per_ha ?? "—"}</td>
                    <td className="py-2 px-2 text-right">
                      {row.total_cost_etb !== null ? row.total_cost_etb.toLocaleString() : "—"}
                    </td>
                    <td className="py-2 pl-2 text-right font-medium" style={{ color: "var(--accent)" }}>
                      {row.net_return_etb !== null ? row.net_return_etb.toLocaleString() : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {harvests.length === 0 ? (
        <div className="surface-subtle p-6 text-center space-y-2">
          <Wheat className="mx-auto h-5 w-5" style={{ color: "var(--text-muted)" }} />
          <p className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
            {dict.harvest.noHistory}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {harvests.map((h) => {
            const revenue = Math.round(h.yield_quintal * h.price_etb_per_quintal);
            const net = Math.round(revenue - h.total_cost_etb);
            return (
              <div
                key={h.id}
                data-testid={`harvest-item-${h.id}`}
                className="surface-subtle p-3.5 text-[12px] space-y-1"
              >
                <div className="flex items-center justify-between font-medium" style={{ color: "var(--text-primary)" }}>
                  <span className="capitalize">
                    {h.season} {h.year} · {h.crop}
                  </span>
                  <span className="tabular-nums font-semibold" style={{ color: "var(--accent)" }}>
                    {h.yield_quintal} q
                  </span>
                </div>
                {h.estimated_yield_quintal !== null && (
                  <p className="text-[11px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                    {dict.harvest.actualVsEst}: {h.yield_quintal} q vs {h.estimated_yield_quintal} q
                  </p>
                )}
                <p className="text-[11px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                  Rev {revenue.toLocaleString()} ETB · Cost {h.total_cost_etb.toLocaleString()} ETB ·{" "}
                  <span
                    className="font-medium"
                    style={{ color: net >= 0 ? "var(--accent)" : "var(--danger)" }}
                  >
                    Net {net.toLocaleString()} ETB
                  </span>
                </p>
              </div>
            );
          })}
        </div>
      )}

      {plot.farmer_id && (
        <Link
          href={`/farmers/${plot.farmer_id}`}
          data-testid="goto-farmer-report"
          className="inline-block text-[12px] font-medium hover:underline"
          style={{ color: "var(--accent)" }}
        >
          {dict.orgs.farmerReportLink} →
        </Link>
      )}
    </div>
  );
}
