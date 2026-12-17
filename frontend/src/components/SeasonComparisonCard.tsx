"use client";

import { BarChart3 } from "lucide-react";
import { useApp } from "./AppContext";
import type { SeasonProductionRow } from "@/lib/types";

interface SeasonComparisonCardProps {
  rows: SeasonProductionRow[];
  title?: string;
}

export function SeasonComparisonCard({ rows, title }: SeasonComparisonCardProps) {
  const { dict } = useApp();
  const missing = dict.orgs.missing;
  const maxYield = Math.max(
    1,
    ...rows.map((r) => (r.avg_yield_q_per_ha !== null ? r.avg_yield_q_per_ha : 0))
  );

  return (
    <section
      data-testid="season-comparison-card"
      className="rounded-2xl border border-stone-200 bg-white p-4 space-y-3"
    >
      <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-stone-900">
        <BarChart3 className="h-4 w-4 text-emerald-700" />
        <span>{title || dict.orgs.seasonComparisonTitle}</span>
      </h2>

      {rows.length === 0 ? (
        <p className="text-xs text-stone-500">{dict.harvest.noHistory}</p>
      ) : (
        <div className="space-y-2.5">
          {rows.map((r) => {
            const pct =
              r.avg_yield_q_per_ha !== null
                ? Math.min(100, Math.round((r.avg_yield_q_per_ha / maxYield) * 100))
                : 0;
            return (
              <div
                key={`${r.year}-${r.season}`}
                data-testid={`season-row-${r.year}-${r.season}`}
                className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between font-extrabold text-stone-900">
                  <span>
                    {r.year} {r.season} (n = {r.n} plots)
                  </span>
                  <span className="text-emerald-900">
                    {r.avg_yield_q_per_ha !== null ? `${r.avg_yield_q_per_ha} q/ha` : missing}
                  </span>
                </div>

                {/* Simple visual bar showing n and relative yield */}
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-stone-200">
                  <div
                    className="h-full rounded-full bg-emerald-700"
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-1 text-[11px] text-stone-700">
                  <span>
                    {dict.orgs.estVsActual}:{" "}
                    {r.avg_estimated_q_per_ha !== null
                      ? `${r.avg_estimated_q_per_ha} vs ${r.avg_yield_q_per_ha ?? missing} q/ha`
                      : missing}
                  </span>
                  <span>
                    {dict.orgs.completionRate}: {r.harvest_completion_rate_pct}%
                  </span>
                  <span>
                    {dict.orgs.costPerQ}:{" "}
                    {r.cost_per_quintal_etb !== null ? `${r.cost_per_quintal_etb} ETB` : missing}
                  </span>
                  <span>
                    {dict.orgs.revPerQ}:{" "}
                    {r.revenue_per_quintal_etb !== null
                      ? `${r.revenue_per_quintal_etb} ETB`
                      : missing}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
