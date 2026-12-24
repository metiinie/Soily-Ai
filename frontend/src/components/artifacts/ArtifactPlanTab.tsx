"use client";

import { AlertTriangle, CloudRain, Mic, RefreshCw, Sprout, Wheat } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { ConfidenceDot } from "@/components/ui/ConfidenceDot";
import { ListenButton } from "@/components/ui/ListenButton";
import type { PlotEvent, Season, SeasonPlan, ThisWeekSummary } from "@/lib/types";

interface ArtifactPlanTabProps {
  plan: SeasonPlan | null;
  thisWeek?: ThisWeekSummary | null;
  latestAlert?: PlotEvent | null;
  busy?: boolean;
  onGeneratePlan: (season: Season) => Promise<void> | void;
  onAskWhy: (question: string, alertId?: string | null) => void;
  onOpenHarvest: () => void;
  onOpenWatch: () => void;
}

export function ArtifactPlanTab({
  plan,
  thisWeek = null,
  latestAlert = null,
  busy = false,
  onGeneratePlan,
  onAskWhy,
  onOpenHarvest,
  onOpenWatch,
}: ArtifactPlanTabProps) {
  const { dict } = useApp();

  const planListenText = plan
    ? `${plan.season} ${plan.year} ${dict.plan.title}: ${plan.crop}. ` +
      (thisWeek ? `${thisWeek.stage_label}. ${thisWeek.next_action}. ` : "") +
      plan.recommendations.map((r) => r.text).join(" ")
    : "";

  const maxScore = plan
    ? Math.max(100, ...plan.ranked_options.map((o) => o.score))
    : 100;

  return (
    <div data-testid="season-plan-card" className="space-y-6">
      {/* Active Watch Alert Banner if urgent */}
      {latestAlert && (
        <div
          data-testid="focused-alert-banner"
          className="rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          style={{ backgroundColor: "var(--warn-soft)" }}
        >
          <div className="space-y-1 min-w-0">
            <p className="inline-flex items-center gap-2 text-[14.5px] font-semibold" style={{ color: "var(--warn)" }}>
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{latestAlert.title}</span>
            </p>
            <p className="text-[13.5px] leading-relaxed" style={{ color: "var(--text-primary)" }}>
              {latestAlert.message}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <ListenButton
              text={latestAlert.message}
              audioUrl={
                latestAlert.payload?.voice_audio_path
                  ? `/api/media/${String(latestAlert.payload.voice_audio_path)}`
                  : null
              }
            />
            <button
              type="button"
              onClick={() => onAskWhy(dict.watch.whyAlert, latestAlert.id)}
              className="btn-outline min-h-[38px] px-3.5 text-[13px]"
            >
              {dict.watch.whyAlert}
            </button>
          </div>
        </div>
      )}

      {/* Season Toggle + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex rounded-full p-1 text-[13.5px]"
          style={{ backgroundColor: "var(--bg-subtle)" }}
        >
          {(["Meher", "Belg"] as Season[]).map((s) => (
            <button
              key={s}
              type="button"
              disabled={busy}
              data-testid={`season-btn-${s}`}
              onClick={() => void onGeneratePlan(s)}
              className="min-h-[38px] rounded-full px-5 font-medium transition"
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

        <div className="flex flex-wrap items-center gap-2">
          {plan && <ListenButton text={planListenText} />}
          <button
            type="button"
            disabled={busy}
            onClick={() => void onGeneratePlan(plan?.season || "Meher")}
            className="btn-outline inline-flex min-h-[40px] items-center gap-2 px-4 text-[13.5px]"
          >
            <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
            <span>{dict.plan.generate}</span>
          </button>
        </div>
      </div>

      {!plan ? (
        <div className="surface-panel p-8 text-center space-y-4">
          <Sprout className="mx-auto h-8 w-8" style={{ color: "var(--accent)" }} />
          <p className="text-[15px]" style={{ color: "var(--text-secondary)" }}>
            {dict.plan.title}
          </p>
          <button
            type="button"
            onClick={() => void onGeneratePlan("Meher")}
            disabled={busy}
            className="btn-primary min-h-[46px] px-6 text-[14.5px]"
          >
            {dict.plan.generate}
          </button>
        </div>
      ) : (
        <>
          {/* Hero Top Crop + Today Action Summary */}
          <div className="surface-panel p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1.5">
                <p
                  className="text-[12px] font-semibold uppercase tracking-wider"
                  style={{ color: "var(--accent)" }}
                >
                  {dict.plan.topPick} · {plan.season} {plan.year}
                </p>
                <h2
                  className="font-display text-[32px] sm:text-[38px] font-normal capitalize leading-tight"
                  style={{ color: "var(--text-primary)" }}
                >
                  {plan.ranked_options[0]?.display_name || plan.crop}
                </h2>
                <p data-testid="plan-rules-source" className="text-[12.5px]" style={{ color: "var(--text-muted)" }}>
                  {plan.source_system || "SAMPLE"} · v{plan.rules_version}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!plan.validated && (
                  <span
                    className="rounded-full px-3.5 py-1.5 text-[12px] font-medium"
                    style={{ backgroundColor: "var(--warn-soft)", color: "var(--warn)" }}
                  >
                    {dict.app.demoBanner}
                  </span>
                )}
              </div>
            </div>

            {thisWeek && (
              <div
                className="surface-subtle p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
                onClick={onOpenWatch}
              >
                <div className="space-y-1">
                  <p className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold" style={{ color: "var(--accent)" }}>
                    <CloudRain className="h-4 w-4" />
                    <span>{dict.watch.thisWeekTitle}: {thisWeek.stage_label}</span>
                  </p>
                  <p className="text-[14px] leading-relaxed" style={{ color: "var(--text-primary)" }}>
                    {thisWeek.next_action}
                  </p>
                </div>
                <span className="text-[12.5px] font-medium shrink-0" style={{ color: "var(--accent)" }}>
                  {dict.watch.alertsTitle} →
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onAskWhy(dict.explain.quickChips.whyCrop)}
                className="btn-primary inline-flex min-h-[44px] items-center gap-2 px-5 text-[14px]"
              >
                <Mic className="h-4 w-4" />
                <span>{dict.plan.askWhyBtn}</span>
              </button>
              <button
                type="button"
                onClick={onOpenHarvest}
                className="btn-outline inline-flex min-h-[44px] items-center gap-2 px-5 text-[14px]"
              >
                <Wheat className="h-4 w-4" style={{ color: "var(--accent)" }} />
                <span>{dict.plan.recordHarvestBtn}</span>
              </button>
            </div>
          </div>

          {/* Big Readable Yield & Profit Range Cards */}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4">
            <div data-testid="plan-yield-estimate" className="surface-panel p-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13.5px] font-medium" style={{ color: "var(--text-secondary)" }}>
                  {dict.learning.yieldEstimateTitle}
                </p>
                {plan.validated && plan.yield_estimate && (
                  <ConfidenceDot level={plan.yield_estimate.confidence} />
                )}
              </div>
              {!plan.validated ? (
                <p
                  data-testid="plan-yield-withheld"
                  className="text-[13.5px] leading-relaxed"
                  style={{ color: "var(--warn)" }}
                >
                  Withheld — sample/unvalidated rules mode. No numeric yield prescription shown.
                </p>
              ) : plan.yield_estimate ? (
                <>
                  <p
                    className="text-[28px] sm:text-[32px] font-semibold tabular-nums leading-tight"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {plan.yield_estimate.yield_range_q[0]}–{plan.yield_estimate.yield_range_q[1]}{" "}
                    <span className="text-[16px] font-normal" style={{ color: "var(--text-muted)" }}>
                      q
                    </span>
                  </p>
                  <p className="text-[13px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                    {plan.yield_estimate.yield_range_q_per_ha[0]}–
                    {plan.yield_estimate.yield_range_q_per_ha[1]} q/ha ·{" "}
                    {plan.yield_estimate.is_baseline
                      ? dict.learning.baselineActive
                      : plan.yield_estimate.model_version}
                  </p>
                </>
              ) : (
                <p className="text-[14px]" style={{ color: "var(--text-muted)" }}>
                  —
                </p>
              )}
            </div>

            <div data-testid="plan-profit-estimate" className="surface-panel p-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13.5px] font-medium" style={{ color: "var(--text-secondary)" }}>
                  {dict.learning.profitEstimateTitle}
                </p>
                {plan.validated && plan.profit_estimate && (
                  <ConfidenceDot level={plan.profit_estimate.confidence} />
                )}
              </div>
              {!plan.validated ? (
                <p
                  data-testid="plan-profit-withheld"
                  className="text-[13.5px] leading-relaxed"
                  style={{ color: "var(--warn)" }}
                >
                  Withheld — requires validated agronomy rules & farmer harvest history.
                </p>
              ) : plan.profit_estimate?.profit_range_etb ? (
                <>
                  <p
                    className="text-[26px] sm:text-[30px] font-semibold tabular-nums leading-tight"
                    style={{ color: "var(--accent)" }}
                  >
                    {plan.profit_estimate.profit_range_etb[0].toLocaleString()}–
                    {plan.profit_estimate.profit_range_etb[1].toLocaleString()}{" "}
                    <span className="text-[15px] font-normal" style={{ color: "var(--text-muted)" }}>
                      ETB
                    </span>
                  </p>
                  <p className="text-[13px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                    {plan.profit_estimate.note}
                  </p>
                </>
              ) : (
                <p className="text-[14px] leading-relaxed" style={{ color: "var(--text-muted)" }}>
                  {dict.learning.profitMissing}
                </p>
              )}
            </div>
          </div>

          {/* Action Plan Recommendations */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <h3 className="text-[17px] font-semibold" style={{ color: "var(--text-primary)" }}>
                {dict.roleUi.actionCenterTitle}
              </h3>
              {!plan.validated && (
                <span
                  data-testid="plan-sample-warning"
                  className="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                  style={{ backgroundColor: "var(--warn-soft)", color: "var(--warn)" }}
                >
                  {dict.app.demoBanner}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3">
              {plan.recommendations.map((rec, idx) => (
                <div key={rec.rule_id} className="surface-panel p-5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold" style={{ color: "var(--accent)" }}>
                      {idx + 1}.{" "}
                      <span className="font-mono font-normal" style={{ color: "var(--text-muted)" }}>
                        {rec.rule_id}
                      </span>
                    </span>
                    {rec.previous_outcome && (
                      <span
                        className="rounded-full px-2.5 py-0.5 text-[11.5px] font-medium"
                        style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
                      >
                        {dict.learning.triedBeforeBadge}
                      </span>
                    )}
                  </div>
                  <p className="text-[15.5px] leading-[1.68]" style={{ color: "var(--text-primary)" }}>
                    {rec.text}
                  </p>
                  <p className="text-[13.5px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                    <strong>{dict.plan.whyLabel}:</strong> {rec.reason}
                  </p>

                  {rec.fertilizer_package && rec.fertilizer_package.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                      {rec.fertilizer_package.map((item, i) => (
                        <div key={i} className="surface-subtle p-3 text-[13px] tabular-nums">
                          <p className="font-semibold" style={{ color: "var(--text-primary)" }}>
                            {item.product}: {item.plot_total_kg} kg
                          </p>
                          <p className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                            {item.rate_kg_per_ha} kg/ha · {item.timing}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {rec.previous_outcome && (
                    <p
                      className="rounded-xl px-3.5 py-2 text-[13px] tabular-nums"
                      style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
                    >
                      {rec.previous_outcome.summary}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Visual Crop Suitability Ranking */}
          <section className="surface-panel p-5 sm:p-6 space-y-4">
            <h3 className="text-[16px] font-semibold" style={{ color: "var(--text-primary)" }}>
              {dict.plan.otherOptions}
            </h3>
            <div className="space-y-3.5">
              {plan.ranked_options.map((opt, idx) => {
                const pct = Math.max(8, Math.min(100, Math.round((opt.score / maxScore) * 100)));
                return (
                  <div
                    key={opt.crop}
                    data-testid={`crop-option-${opt.crop}`}
                    className="space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[14.5px]">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-6 text-[13px] font-semibold tabular-nums"
                          style={{ color: idx === 0 ? "var(--accent)" : "var(--text-muted)" }}
                        >
                          #{idx + 1}
                        </span>
                        <span
                          className={idx === 0 ? "font-semibold" : "font-medium"}
                          style={{ color: "var(--text-primary)" }}
                        >
                          {opt.display_name}
                        </span>
                        <span
                          className="rounded-full px-2 py-0.5 text-[11px]"
                          style={{ backgroundColor: "var(--bg-subtle)", color: "var(--text-muted)" }}
                        >
                          {opt.status}
                        </span>
                      </div>
                      <span className="font-semibold tabular-nums" style={{ color: "var(--text-primary)" }}>
                        {opt.score}
                      </span>
                    </div>
                    <div
                      className="h-2.5 w-full overflow-hidden rounded-full"
                      style={{ backgroundColor: "var(--bg-subtle)" }}
                    >
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: idx === 0 ? "var(--accent)" : "var(--border-strong)",
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
