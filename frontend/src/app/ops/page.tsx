"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { WorkspaceShell } from "@/components/workspace/WorkspaceShell";

interface OpsSnapshot {
  env: string;
  uptime_sec: number;
  providers: Array<{
    category: string;
    provider: string;
    calls: number;
    failures: number;
    failure_rate_pct: number;
    avg_latency_ms: number;
    p95_latency_ms: number;
    status: string;
  }>;
  usage_and_budgets?: {
    usage: { estimatedSpendEtb: number };
    costBudgets: { dailyBudgetEtb: number; dailyUtilizationPct: number };
  };
  alerts: Array<{ ts: string; severity: string; title: string; detail: string }>;
  recent_errors: Array<{ ts: string; source: string; message: string }>;
}

export default function OpsPage() {
  const router = useRouter();
  const [data, setData] = useState<OpsSnapshot | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/ops/status", { cache: "no-store" });
    if (res.status === 401) {
      router.replace("/login");
      return;
    }
    if (res.status === 403) {
      router.replace("/partner");
      return;
    }
    if (res.ok) setData((await res.json()) as OpsSnapshot);
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <WorkspaceShell title="Operations & Reliability">
      <div className="mx-auto max-w-5xl px-4 py-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="font-display text-[28px] font-normal text-[var(--text-primary)]">Operations & Reliability</h1>
            <p className="text-[13px] text-[var(--text-secondary)]">
              Env: {data?.env || "—"} · Uptime: {data?.uptime_sec ?? 0}s
            </p>
          </div>
          <button type="button" onClick={() => void load()} className="btn-outline inline-flex h-9 items-center gap-1.5 px-3 text-[12px]">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="surface-panel p-4">
            <p className="text-[11px] text-[var(--text-muted)]">Estimated Spend Today</p>
            <p className="mt-1 text-[22px] font-semibold tabular-nums">
              {data?.usage_and_budgets?.usage.estimatedSpendEtb ?? 0} ETB
            </p>
          </div>
          <div className="surface-panel p-4">
            <p className="text-[11px] text-[var(--text-muted)]">Daily Budget</p>
            <p className="mt-1 text-[22px] font-semibold tabular-nums">
              {data?.usage_and_budgets?.costBudgets.dailyBudgetEtb ?? 0} ETB
            </p>
          </div>
          <div className="surface-panel p-4">
            <p className="text-[11px] text-[var(--text-muted)]">Active Alerts</p>
            <p className="mt-1 text-[22px] font-semibold tabular-nums">{data?.alerts.length ?? 0}</p>
          </div>
        </div>

        <section className="space-y-2">
          <h2 className="text-[12px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">Providers</h2>
          <div className="surface-panel overflow-x-auto px-4">
            <table className="w-full text-left text-[13px] tabular-nums">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                  <th className="py-2.5 pr-3 font-medium">Provider</th>
                  <th className="py-2.5 px-2 font-medium text-right">Calls</th>
                  <th className="py-2.5 px-2 font-medium text-right">Fail %</th>
                  <th className="py-2.5 px-2 font-medium text-right">Avg ms</th>
                  <th className="py-2.5 pl-2 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {(data?.providers || []).length === 0 ? (
                  <tr><td colSpan={5} className="py-6 text-center text-[var(--text-muted)]">No provider calls logged yet.</td></tr>
                ) : (
                  (data?.providers || []).map((p) => (
                    <tr key={`${p.category}:${p.provider}`}>
                      <td className="py-2.5 pr-3 font-medium">{p.category}:{p.provider}</td>
                      <td className="py-2.5 px-2 text-right">{p.calls}</td>
                      <td className="py-2.5 px-2 text-right">{p.failure_rate_pct}%</td>
                      <td className="py-2.5 px-2 text-right">{p.avg_latency_ms}</td>
                      <td className="py-2.5 pl-2 text-right capitalize">{p.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </WorkspaceShell>
  );
}
