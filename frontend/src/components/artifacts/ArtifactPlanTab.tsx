"use client";

import { RefreshCw, Sparkles } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { ConfidenceDot } from "@/components/ui/ConfidenceDot";
import { ListenButton } from "@/components/ui/ListenButton";
import type { Season, SeasonPlan } from "@/lib/types";

interface ArtifactPlanTabProps {
  plan: SeasonPlan | null;
  busy?: boolean;
  onGeneratePlan: (season: Season) => Promise<void> | void;
  onAskWhy: (question: string) => void;
}

export function ArtifactPlanTab({
  plan,
  busy = false,
  onGeneratePlan,
  onAskWhy,
}: ArtifactPlanTabProps) {
  const { dict } = useApp();

  const planListenText = plan
    ? `${plan.season} ${plan.year} plan for ${plan.crop}. ` +
      plan.recommendations.map((r) => r.text).join(" ")
    : "";

  return (
    <div data-testid="season-plan-card" className="space-y-6">
      <div className="flex items-center justify-between gap-2">
        <div
          className="inline-flex rounded-full p-0.5 text-[12px]"
          style={{ backgroundColor: "var(--bg-subtle)" }}
        >
          {(["Meher", "Belg"] as Season[]).map((s) => (
            <button
              key={s}
              type="button"
              disabled={busy}
              data-testid={`season-btn-${s}`}
              onClick={() => void onGeneratePlan(s)}
              className="rounded-full px-3.5 py-1 font-medium transition"
              style={
                plan?.season === s
                  ? { backgroundColor: "var(--bg-elevated)", color: "var(--text-primary)" }
                  : { color: "var(--text-secondary)" }
              }
            >
              {s === "Meher" ? dict.plan.seasonMeher : dict.plan.seasonBelg}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          {plan && <ListenButton compact text={planListenText} />}
          <button
            type="button"
            disabled={busy}
            onClick={() => void onGeneratePlan(plan?.season || "Meher")}
            className="btn-ghost flex h-8 w-8 items-center justify-center rounded-full"
            title="Regenerate plan"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {!plan ? (
        <div className="surface-subtle p-4 space-y-3 text-[13px]" style={{ color: "var(--text-secondary)" }}>
          <p>No season plan generated yet.</p>
          <button
            type="button"
            onClick={() => void onGeneratePlan("Meher")}
            disabled={busy}
            className="btn-primary h-9 px-4 text-[12px]"
          >
            Generate Meher plan
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
            <div>
              <p className="font-display text-[22px] font-normal capitalize" style={{ color: "var(--text-primary)" }}>
                {plan.crop} · {plan.season} {plan.year}
              </p>
              <p data-testid="plan-rules-source" className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                {plan.source_system || "SAMPLE"} · v{plan.rules_version}
              </p>
            </div>
            {!plan.validated && (
              <span
                className="rounded-full px-2.5 py-0.5 text-[10px] font-medium"
                style={{ backgroundColor: "var(--warn-soft)", color: "var(--warn)" }}
              >
                Demo guidance
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div data-testid="plan-yield-estimate" className="surface-subtle p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-1">
                <p className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                  {dict.learning.yieldEstimateTitle}
                </p>
                {plan.yield_estimate && (
                  <ConfidenceDot level={plan.yield_estimate.confidence} compact />
                )}
              </div>
              {plan.yield_estimate ? (
                <>
                  <p className="text-[16px] font-medium tabular-nums" style={{ color: "var(--text-primary)" }}>
                    {plan.yield_estimate.yield_range_q[0]}–{plan.yield_estimate.yield_range_q[1]} q
                  </p>
                  <p className="text-[11px] tabular-nums" style={{ color: "var(--text-muted)" }}>
                    {plan.yield_estimate.yield_range_q_per_ha[0]}–
                    {plan.yield_estimate.yield_range_q_per_ha[1]} q/ha ·{" "}
                    {plan.yield_estimate.is_baseline ? "Baseline" : plan.yield_estimate.model_version}
                  </p>
                </>
              ) : (
                <p className="text-[12px]" style={{ color: "var(--text-muted)" }}>No estimate</p>
              )}
            </div>

            <div data-testid="plan-profit-estimate" className="surface-subtle p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-1">
                <p className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                  {dict.learning.profitEstimateTitle}
                </p>
                {plan.profit_estimate && (
                  <ConfidenceDot level={plan.profit_estimate.confidence} compact />
                )}
              </div>
              {plan.profit_estimate?.profit_range_etb ? (
                <>
                  <p className="text-[16px] font-medium tabular-nums" style={{ color: "var(--text-primary)" }}>
                    {plan.profit_estimate.profit_range_etb[0].toLocaleString()}–
                    {plan.profit_estimate.profit_range_etb[1].toLocaleString()} ETB
                  </p>
                  <p className="text-[11px] line-clamp-2" style={{ color: "var(--text-muted)" }}>
                    {plan.profit_estimate.note}
                  </p>
                </>
              ) : (
                <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                  {plan.profit_estimate?.note || "Needs farmer price/cost history."}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-[11px] font-medium uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              {dict.plan.otherOptions}
            </h4>
            <div className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
              {plan.ranked_options.map((opt, idx) => (
                <div
                  key={opt.crop}
                  data-testid={`crop-option-${opt.crop}`}
                  className="flex items-center justify-between py-2 text-[13px]"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] w-4 tabular-nums" style={{ color: "var(--text-muted)" }}>
                      {idx + 1}.
                    </span>
                    <span
                      className={idx === 0 ? "font-medium" : ""}
                      style={{ color: idx === 0 ? "var(--text-primary)" : "var(--text-secondary)" }}
                    >
                      {opt.display_name}
                    </span>
                    <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                      {opt.status}
                    </span>
                  </div>
                  <span className="text-[12px] font-medium tabular-nums" style={{ color: "var(--text-secondary)" }}>
                    {opt.score}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-[11px] font-medium uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              {dict.plan.title}
            </h4>
            {plan.recommendations.map((rec) => (
              <div key={rec.rule_id} className="surface-subtle p-3.5 space-y-1.5 text-[12.5px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px]" style={{ color: "var(--text-muted)" }}>
                    {rec.rule_id}
                  </span>
                  {rec.previous_outcome && (
                    <span
                      className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                      style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
                    >
                      Tried before
                    </span>
                  )}
                </div>
                <p className="leading-relaxed" style={{ color: "var(--text-primary)" }}>
                  {rec.text}
                </p>
                <p className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                  {rec.reason}
                </p>
                {rec.previous_outcome && (
                  <p className="text-[11px] tabular-nums" style={{ color: "var(--accent)" }}>
                    {rec.previous_outcome.summary}
                  </p>
                )}
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onAskWhy(dict.explain.quickChips.whyCrop)}
            className="btn-outline flex h-9.5 w-full items-center justify-center gap-1.5 text-[12.5px]"
          >
            <Sparkles className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
            <span>{dict.explain.quickChips.whyCrop}</span>
          </button>
        </>
      )}
    </div>
  );
}
