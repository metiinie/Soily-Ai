"use client";

import { BellOff, CalendarPlus, CloudRain, Leaf, RefreshCw, Sparkles } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { ConfidenceDot } from "@/components/ui/ConfidenceDot";
import { ListenButton } from "@/components/ui/ListenButton";
import type {
  Plot,
  PlotEvent,
  PlotIndicator,
  SeasonActivity,
  ThisWeekSummary,
  WatchAlertType,
} from "@/lib/types";

interface ArtifactWatchTabProps {
  plot: Plot;
  thisWeek: ThisWeekSummary | null;
  indicators: PlotIndicator[];
  events: PlotEvent[];
  activities: SeasonActivity[];
  onRunWatch: () => Promise<void> | void;
  onToggleMute: (type: WatchAlertType) => Promise<void> | void;
  onOpenActivityModal: () => void;
  onExplainAlert: (alertId: string) => void;
  busy?: boolean;
}

export function ArtifactWatchTab({
  plot,
  thisWeek,
  indicators,
  events,
  activities,
  onRunWatch,
  onToggleMute,
  onOpenActivityModal,
  onExplainAlert,
  busy = false,
}: ArtifactWatchTabProps) {
  const { dict } = useApp();
  const latestInd = indicators[0] || null;
  const muted = new Set<WatchAlertType>(plot.muted_alert_types || []);
  const watchAlerts = events.filter((e) =>
    ["dry_spell", "heavy_rain", "vegetation_drop"].includes(e.event_type)
  );

  const alertTypes: Array<{ id: WatchAlertType; label: string }> = [
    { id: "dry_spell", label: dict.watch.typeDrySpell },
    { id: "heavy_rain", label: dict.watch.typeHeavyRain },
    { id: "vegetation_drop", label: dict.watch.typeVegDrop },
  ];

  const rainPct =
    latestInd?.rain_7d_mm !== null && latestInd?.rain_7d_mm !== undefined && thisWeek
      ? Math.max(
          6,
          Math.min(
            100,
            Math.round((latestInd.rain_7d_mm / Math.max(1, thisWeek.normal_rain_7d_mm_range[1] * 1.25)) * 100)
          )
        )
      : 0;

  const rainPlainText = latestInd
    ? latestInd.rain_status === "low"
      ? dict.roleUi.rainLow
      : latestInd.rain_status === "high"
        ? dict.roleUi.rainHigh
        : dict.roleUi.rainNormal
    : "";

  const vegPlainText = latestInd
    ? latestInd.vegetation_status === "no_data" || !latestInd.ndvi_range
      ? dict.roleUi.vegCloudy
      : latestInd.vegetation_status === "below_normal"
        ? dict.roleUi.vegLow
        : dict.roleUi.vegGood
    : "";

  return (
    <div data-testid="watch-section" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            className="font-display text-[26px] sm:text-[30px] font-normal leading-tight"
            style={{ color: "var(--text-primary)" }}
          >
            {dict.watch.thisWeekTitle}
          </h2>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void onRunWatch()}
          data-testid="run-watch-btn"
          className="btn-primary inline-flex min-h-[44px] items-center gap-2 px-5 text-[14px]"
        >
          <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
          <span>{dict.watch.runCheck}</span>
        </button>
      </div>

      {thisWeek && (
        <section className="surface-panel p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span
                  className="rounded-full px-3 py-0.5 text-[12px] font-medium capitalize"
                  style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
                >
                  {thisWeek.crop}
                </span>
                {thisWeek.days_after_planting !== null && (
                  <span className="text-[13px] font-medium tabular-nums" style={{ color: "var(--text-muted)" }}>
                    {thisWeek.days_after_planting} {dict.watch.daysAfterPlanting}
                  </span>
                )}
              </div>
              <h3
                className="font-display text-[24px] sm:text-[28px] font-normal pt-1"
                style={{ color: "var(--text-primary)" }}
              >
                {thisWeek.stage_label}
              </h3>
            </div>
            <ListenButton text={`${thisWeek.stage_label}. ${thisWeek.next_action}`} />
          </div>

          <p className="text-[15.5px] leading-[1.65]" style={{ color: "var(--text-primary)" }}>
            {thisWeek.next_action}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-[13.5px] tabular-nums">
            <div className="surface-subtle px-4 py-3">
              <p className="text-[12px]" style={{ color: "var(--text-muted)" }}>
                {dict.watch.rainIndicator}
              </p>
              <p className="font-semibold text-[16px]" style={{ color: "var(--text-primary)" }}>
                {thisWeek.normal_rain_7d_mm_range[0]}–{thisWeek.normal_rain_7d_mm_range[1]} mm
              </p>
            </div>
            <div className="surface-subtle px-4 py-3">
              <p className="text-[12px]" style={{ color: "var(--text-muted)" }}>
                {dict.watch.vegIndicator}
              </p>
              <p className="font-semibold text-[16px]" style={{ color: "var(--text-primary)" }}>
                {thisWeek.normal_ndvi_range[0]}–{thisWeek.normal_ndvi_range[1]}
              </p>
            </div>
          </div>
        </section>
      )}

      <section className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4">
        <div className="surface-panel p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-2 text-[15px] font-semibold" style={{ color: "var(--text-primary)" }}>
              <CloudRain className="h-4.5 w-4.5" style={{ color: "var(--accent)" }} />
              {dict.watch.rainIndicator}
            </h3>
            {latestInd && <ConfidenceDot level={latestInd.weather_confidence} />}
          </div>
          {latestInd && latestInd.rain_7d_mm !== null ? (
            <>
              <p className="text-[30px] font-semibold tabular-nums leading-tight" style={{ color: "var(--text-primary)" }}>
                {latestInd.rain_7d_mm} <span className="text-[16px] font-normal" style={{ color: "var(--text-muted)" }}>mm</span>
              </p>
              <div className="h-3 w-full overflow-hidden rounded-full" style={{ backgroundColor: "var(--bg-subtle)" }}>
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${rainPct}%`,
                    backgroundColor:
                      latestInd.rain_status === "low" || latestInd.rain_status === "high"
                        ? "var(--warn)"
                        : "var(--accent)",
                  }}
                />
              </div>
              <p className="text-[13.5px] font-medium" style={{ color: latestInd.rain_status === "normal" ? "var(--accent)" : "var(--warn)" }}>
                {rainPlainText}
              </p>
            </>
          ) : (
            <p className="text-[14px]" style={{ color: "var(--text-muted)" }}>
              {dict.watch.runCheck}
            </p>
          )}
        </div>

        <div className="surface-panel p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-2 text-[15px] font-semibold" style={{ color: "var(--text-primary)" }}>
              <Leaf className="h-4.5 w-4.5" style={{ color: "var(--accent)" }} />
              {dict.watch.vegIndicator}
            </h3>
            {latestInd && <ConfidenceDot level={latestInd.satellite_confidence} />}
          </div>
          {latestInd ? (
            latestInd.vegetation_status === "no_data" || !latestInd.ndvi_range ? (
              <>
                <p className="text-[20px] font-semibold" style={{ color: "var(--text-secondary)" }}>
                  {dict.watch.noData}
                </p>
                <p className="text-[13px]" style={{ color: "var(--text-muted)" }}>
                  {vegPlainText}
                </p>
              </>
            ) : (
              <>
                <p className="text-[30px] font-semibold tabular-nums leading-tight" style={{ color: "var(--text-primary)" }}>
                  {latestInd.ndvi_range[0]}–{latestInd.ndvi_range[1]}
                </p>
                <p
                  className="text-[13.5px] font-medium"
                  style={{ color: latestInd.vegetation_status === "below_normal" ? "var(--warn)" : "var(--accent)" }}
                >
                  {vegPlainText}
                </p>
              </>
            )
          ) : (
            <p className="text-[14px]" style={{ color: "var(--text-muted)" }}>
              {dict.watch.noData}
            </p>
          )}
        </div>
      </section>

      <section className="surface-panel p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[17px] font-semibold" style={{ color: "var(--text-primary)" }}>
            {dict.watch.alertsTitle} ({watchAlerts.length})
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {alertTypes.map((at) => {
              const isMuted = muted.has(at.id);
              return (
                <button
                  key={at.id}
                  type="button"
                  onClick={() => void onToggleMute(at.id)}
                  className={`pill-chip inline-flex min-h-[36px] items-center gap-1.5 px-3 text-[12.5px] font-medium ${
                    isMuted ? "opacity-50 line-through" : ""
                  }`}
                >
                  {isMuted && <BellOff className="h-3.5 w-3.5" />}
                  <span>{at.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {watchAlerts.length === 0 ? (
          <p className="surface-subtle p-5 text-[14px]" style={{ color: "var(--text-secondary)" }}>
            {dict.watch.noAlerts}
          </p>
        ) : (
          <div className="space-y-3">
            {watchAlerts.map((ev) => (
              <div
                key={ev.id}
                className="rounded-2xl p-4 sm:p-5 space-y-3"
                style={{ backgroundColor: "var(--warn-soft)" }}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="text-[16px] font-semibold" style={{ color: "var(--warn)" }}>
                    {ev.title}
                  </p>
                  <span className="text-[12px] tabular-nums" style={{ color: "var(--text-muted)" }}>
                    {String(ev.payload?.observed_date || ev.created_at.slice(0, 10))}
                  </span>
                </div>
                <p className="text-[14.5px] leading-relaxed" style={{ color: "var(--text-primary)" }}>
                  {ev.message}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <ListenButton
                    text={ev.message}
                    audioUrl={
                      ev.payload?.voice_audio_path
                        ? `/api/media/${String(ev.payload.voice_audio_path)}`
                        : null
                    }
                  />
                  <button
                    type="button"
                    onClick={() => onExplainAlert(ev.id)}
                    className="btn-outline inline-flex min-h-[38px] items-center gap-1.5 px-4 text-[13px]"
                    style={{ color: "var(--accent)" }}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{dict.watch.whyAlert}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="surface-panel p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[17px] font-semibold" style={{ color: "var(--text-primary)" }}>
            {dict.watch.activityLogTitle} ({activities.length})
          </h3>
          <button
            type="button"
            onClick={onOpenActivityModal}
            className="btn-outline inline-flex min-h-[42px] items-center gap-2 px-4 text-[13.5px]"
          >
            <CalendarPlus className="h-4 w-4" />
            <span>{dict.watch.saveActivity}</span>
          </button>
        </div>

        {activities.length === 0 ? (
          <p className="text-[14px]" style={{ color: "var(--text-muted)" }}>
            {dict.watch.noActivities}
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {activities.map((a) => (
              <div key={a.id} className="surface-subtle p-4 space-y-1">
                <div className="flex items-center justify-between text-[14px] font-semibold" style={{ color: "var(--text-primary)" }}>
                  <span className="capitalize">
                    {a.activity_type} · {a.crop}
                  </span>
                  <span className="text-[12px] font-normal tabular-nums" style={{ color: "var(--text-muted)" }}>
                    {a.activity_date}
                  </span>
                </div>
                {(a.input_type || a.amount || a.notes) && (
                  <p className="text-[13px]" style={{ color: "var(--text-secondary)" }}>
                    {[a.input_type, a.amount, a.notes].filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
