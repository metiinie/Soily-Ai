"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { WorkspaceShell } from "@/components/workspace/WorkspaceShell";

interface CropEvalRow {
  crop: string;
  seasons_count: number;
  plots_count: number;
  holdout_n: number;
  gate_met: boolean;
  gate_reasons: string[];
  baseline_mae_q_per_ha: number | null;
  model_mae_q_per_ha: number | null;
  beats_baseline: boolean;
  eligible_to_ship: boolean;
}

interface EvalSummary {
  evaluated_at: string;
  active_mode: "auto" | "baseline";
  minimum_gate: { min_seasons: number; min_plots_per_crop: number; min_holdout_plots: number };
  by_crop: CropEvalRow[];
}

export default function LearningPage() {
  const { dict } = useApp();
  const router = useRouter();
  const [summary, setSummary] = useState<EvalSummary | null>(null);
  const [switching, setSwitching] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/learning/evaluation", { cache: "no-store" });
    if (res.status === 401) {
      router.replace("/login");
      return;
    }
    if (res.status === 403) {
      router.replace("/partner");
      return;
    }
    if (res.ok) setSummary((await res.json()) as EvalSummary);
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const switchMode = async (mode: "auto" | "baseline") => {
    setSwitching(true);
    try {
      const res = await fetch("/api/learning/model-switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      if (res.ok) await load();
    } finally {
      setSwitching(false);
    }
  };

  return (
    <WorkspaceShell title={dict.learning.title}>
      <div className="mx-auto max-w-4xl px-4 py-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-[28px] font-normal tracking-tight text-[var(--text-primary)]">{dict.learning.title}</h1>
            <p className="text-[13px] text-[var(--text-secondary)]">
              Shipping gate: {summary?.minimum_gate.min_seasons ?? 2}+ seasons,{" "}
              {summary?.minimum_gate.min_plots_per_crop ?? 30}+ plots/crop,{" "}
              {summary?.minimum_gate.min_holdout_plots ?? 10}+ held-out plots, lower MAE/RMSE than baseline.
            </p>
          </div>
          <div className="inline-flex rounded-lg bg-[var(--bg-subtle)] p-0.5 text-[12px]">
            <button
              type="button"
              disabled={switching}
              data-testid="switch-baseline-btn"
              onClick={() => void switchMode("baseline")}
              className={`rounded-md px-3 py-1.5 font-medium ${
                summary?.active_mode === "baseline" ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs" : "text-[var(--text-secondary)]"
              }`}
            >
              Baseline only
            </button>
            <button
              type="button"
              disabled={switching}
              data-testid="switch-auto-btn"
              onClick={() => void switchMode("auto")}
              className={`rounded-md px-3 py-1.5 font-medium ${
                summary?.active_mode === "auto" ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs" : "text-[var(--text-secondary)]"
              }`}
            >
              Auto (gated)
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          {(summary?.by_crop || []).map((row) => (
            <div key={row.crop} data-testid={`eval-crop-${row.crop}`} className="surface-panel p-4 space-y-2 text-[13px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold capitalize text-[var(--text-primary)]">{row.crop}</h2>
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${row.eligible_to_ship ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "bg-[var(--warn-soft)] text-[var(--warn)]"}`}>
                  {row.eligible_to_ship ? "Eligible to ship" : "Staying on baseline"}
                </span>
              </div>
              <div className="flex flex-wrap gap-4 text-[12px] text-[var(--text-secondary)] tabular-nums">
                <span>Seasons: {row.seasons_count}</span>
                <span>Plots: {row.plots_count}</span>
                <span>Holdout: {row.holdout_n}</span>
                <span>Baseline MAE: {row.baseline_mae_q_per_ha ?? "—"}</span>
                <span>Model MAE: {row.model_mae_q_per_ha ?? "—"}</span>
              </div>
              {row.gate_reasons.length > 0 && (
                <p className="text-[11px] text-[var(--text-muted)]">{row.gate_reasons.join(" · ")}</p>
              )}
            </div>
          ))}
        </div>
      </div>
    </WorkspaceShell>
  );
}
