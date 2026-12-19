"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, RefreshCw, SlidersHorizontal } from "lucide-react";
import { useApp } from "@/components/AppContext";

interface CropEvalReport {
  crop: string;
  seasons_count: number;
  plots_count: number;
  train_n: number;
  holdout_n: number;
  gate_met: boolean;
  gate_reasons: string[];
  baseline_model_version: string;
  baseline_mae_q_per_ha: number | null;
  baseline_rmse_q_per_ha: number | null;
  baseline_coverage_pct: number | null;
  explainable_model_version: string;
  model_mae_q_per_ha: number | null;
  model_rmse_q_per_ha: number | null;
  model_coverage_pct: number | null;
  beats_baseline: boolean;
  eligible_to_ship: boolean;
}

interface EvaluationSummary {
  evaluated_at: string;
  active_mode: "auto" | "baseline";
  minimum_gate: {
    min_seasons: number;
    min_plots_per_crop: number;
    min_holdout_plots: number;
  };
  by_crop: CropEvalReport[];
}

export default function LearningEvaluationPage() {
  const { dict } = useApp();
  const router = useRouter();
  const [summary, setSummary] = useState<EvaluationSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [switching, setSwitching] = useState(false);

  const loadEval = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/learning/evaluation", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (res.ok) {
        setSummary((await res.json()) as EvaluationSummary);
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadEval();
  }, [loadEval]);

  const switchMode = async (mode: "auto" | "baseline") => {
    setSwitching(true);
    try {
      const res = await fetch("/api/learning/model-switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      if (res.ok) {
        await loadEval();
      }
    } finally {
      setSwitching(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-extrabold text-[#123826]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{dict.app.back}</span>
        </Link>
        <button
          type="button"
          onClick={() => void loadEval()}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#d6d0c2] bg-white px-3 text-xs font-bold text-stone-800 shadow-2xs"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>{dict.app.retry}</span>
        </button>
      </div>

      <section className="soily-card p-4 space-y-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-100 text-[#123826]">
            <SlidersHorizontal className="h-4 w-4" />
          </span>
          <h1 className="text-lg font-extrabold tracking-tight text-stone-900">
            {dict.learning.evalTitle}
          </h1>
        </div>

        <p className="rounded-xl border border-amber-200 bg-amber-50/90 p-3 text-xs font-semibold text-amber-950 leading-relaxed">
          {dict.learning.gateBanner}
        </p>

        {summary && (
          <div className="space-y-3">
            <div className="soily-card-subtle flex flex-wrap items-center justify-between gap-2.5 p-3.5 text-xs">
              <div>
                <p className="font-extrabold text-stone-900">
                  {summary.active_mode === "baseline"
                    ? dict.learning.baselineActive
                    : dict.learning.explainableActive}
                </p>
                <p className="mt-0.5 text-[11px] text-stone-500 tabular-nums">
                  Gate: {summary.minimum_gate.min_seasons}+ seasons ·{" "}
                  {summary.minimum_gate.min_plots_per_crop}+ plots/crop ·{" "}
                  {summary.minimum_gate.min_holdout_plots}+ hold-out plots
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={switching || summary.active_mode === "baseline"}
                  onClick={() => void switchMode("baseline")}
                  data-testid="switch-baseline-btn"
                  className="min-h-[40px] rounded-xl border border-[#d6d0c2] bg-white px-3 text-xs font-bold text-stone-900 disabled:opacity-45"
                >
                  {dict.learning.switchBaselineBtn}
                </button>
                <button
                  type="button"
                  disabled={switching || summary.active_mode === "auto"}
                  onClick={() => void switchMode("auto")}
                  data-testid="switch-auto-btn"
                  className="min-h-[40px] rounded-xl bg-[#1a5338] px-3 text-xs font-extrabold text-white disabled:opacity-45"
                >
                  {dict.learning.switchAutoBtn}
                </button>
              </div>
            </div>

            {summary.by_crop.length === 0 ? (
              <p className="text-xs text-stone-600">{dict.orgs.missing}</p>
            ) : (
              summary.by_crop.map((row) => (
                <div
                  key={row.crop}
                  data-testid={`eval-crop-${row.crop}`}
                  className="soily-card-subtle p-3.5 text-xs space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold uppercase tracking-tight text-stone-900">
                      {row.crop}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                        row.eligible_to_ship
                          ? "bg-[#1a5338] text-lime-200"
                          : "bg-amber-200 text-amber-950"
                      }`}
                    >
                      {row.eligible_to_ship ? "Eligible to ship" : "Baseline only"}
                    </span>
                  </div>
                  <p className="text-stone-700 tabular-nums">
                    Seasons: <strong>{row.seasons_count}</strong> · Plots:{" "}
                    <strong>{row.plots_count}</strong> (train {row.train_n}, hold-out{" "}
                    {row.holdout_n})
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl bg-white border border-[#e5dfd0] p-2.5 tabular-nums">
                      <p className="font-extrabold text-stone-800">{row.baseline_model_version}</p>
                      <p className="mt-0.5 text-stone-600">
                        MAE: {row.baseline_mae_q_per_ha ?? dict.orgs.missing} q/ha
                      </p>
                      <p className="text-stone-600">
                        RMSE: {row.baseline_rmse_q_per_ha ?? dict.orgs.missing} q/ha
                      </p>
                    </div>
                    <div className="rounded-xl bg-white border border-[#e5dfd0] p-2.5 tabular-nums">
                      <p className="font-extrabold text-stone-800">{row.explainable_model_version}</p>
                      <p className="mt-0.5 text-stone-600">
                        MAE: {row.model_mae_q_per_ha ?? dict.orgs.missing} q/ha
                      </p>
                      <p className="text-stone-600">
                        RMSE: {row.model_rmse_q_per_ha ?? dict.orgs.missing} q/ha
                      </p>
                    </div>
                  </div>
                  {row.gate_reasons.length > 0 && (
                    <ul className="list-disc pl-4 text-[11px] text-amber-900 space-y-0.5">
                      {row.gate_reasons.map((reason, i) => (
                        <li key={i}>{reason}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </section>
    </div>
  );
}
