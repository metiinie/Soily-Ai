"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { WorkspaceShell } from "@/components/workspace/WorkspaceShell";
import type { Farmer, Plot, SeasonProductionRow } from "@/lib/types";

export default function FarmerReportPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [farmer, setFarmer] = useState<Farmer | null>(null);
  const [plots, setPlots] = useState<Plot[]>([]);
  const [rows, setRows] = useState<SeasonProductionRow[]>([]);

  useEffect(() => {
    fetch(`/api/farmers/${id}/summary`, { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (res.status === 403) {
          router.replace("/partner");
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as {
            farmer: Farmer;
            plots: Plot[];
            season_comparison: SeasonProductionRow[];
          };
          setFarmer(data.farmer);
          setPlots(data.plots || []);
          setRows(data.season_comparison || []);
        }
      })
      .catch(() => {});
  }, [id, router]);

  return (
    <WorkspaceShell title={farmer?.name || "Farmer report"} subtitle={farmer?.village_or_woreda}>
      <div className="mx-auto max-w-4xl px-4 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-[28px] font-normal text-[var(--text-primary)]">{farmer?.name || "Farmer report"}</h1>
            <p className="text-[13px] text-[var(--text-secondary)]">
              {farmer?.village_or_woreda} · {plots.length} plot(s)
            </p>
          </div>
          <div className="flex gap-2">
            <a href={`/api/farmers/${id}/report.csv`} className="btn-outline inline-flex h-9 items-center gap-1.5 px-3 text-[12px]">
              <Download className="h-3.5 w-3.5" /> CSV
            </a>
            <a href={`/api/farmers/${id}/report.pdf`} className="btn-outline inline-flex h-9 items-center gap-1.5 px-3 text-[12px]">
              <Download className="h-3.5 w-3.5" /> PDF
            </a>
          </div>
        </div>

        <div className="surface-panel overflow-x-auto px-4">
          <table className="w-full text-left text-[13px] tabular-nums">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                <th className="py-2.5 pr-3 font-medium">Season</th>
                <th className="py-2.5 px-2 font-medium text-right">Yield (q)</th>
                <th className="py-2.5 px-2 font-medium text-right">q/ha</th>
                <th className="py-2.5 px-2 font-medium text-right">Cost ETB</th>
                <th className="py-2.5 pl-2 font-medium text-right">Net ETB</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-[var(--text-muted)]">No harvest seasons recorded yet.</td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={`${r.year}-${r.season}`}>
                    <td className="py-2.5 pr-3 font-medium text-[var(--text-primary)]">{r.year} {r.season}</td>
                    <td className="py-2.5 px-2 text-right">{r.total_yield_q ?? "—"}</td>
                    <td className="py-2.5 px-2 text-right">{r.avg_yield_q_per_ha ?? "—"}</td>
                    <td className="py-2.5 px-2 text-right">{r.total_cost_etb?.toLocaleString() ?? "—"}</td>
                    <td className="py-2.5 pl-2 text-right font-medium text-[var(--accent)]">
                      {r.net_return_etb?.toLocaleString() ?? "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </WorkspaceShell>
  );
}
