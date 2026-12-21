"use client";

import { BellOff, CalendarPlus, CloudRain, Sparkles } from "lucide-react";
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

const ALERT_TYPES: Array<{ id: WatchAlertType; label: string }> = [
  { id: "dry_spell", label: "Dry spell" },
  { id: "heavy_rain", label: "Heavy rain" },
  { id: "vegetation_drop", label: "NDVI drop" },
];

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

  return (
    <div data-testid="watch-section" className="space-y-6">
      {thisWeek && (
        <section className="surface-subtle p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-medium" style={{ color: "var(--text-primary)" }}>
              {dict.watch.thisWeekTitle}
            </h3>
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-medium capitalize"
              style={{ backgroundColor: "var(--bg-active)", color: "var(--text-secondary)" }}
            >
              {thisWeek.crop}
            </span>
          </div>
          <p className="text-[15px] font-medium" style={{ color: "var(--accent)" }}>
            {thisWeek.stage_label}
            {thisWeek.days_after_planting !== null && (
              <span className="ml-1.5 text-[11px] font-normal tabular-nums" style={{ color: "var(--text-muted)" }}>
                Day {thisWeek.days_after_planting}
              </span>
            )}
          </p>
          <p className="text-[12.5px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            {thisWeek.next_action}
          </p>
          <div className="flex flex-wrap gap-3 pt-1 text-[11px] tabular-nums" style={{ color: "var(--text-muted)" }}>
            <span>
              Normal rain: {thisWeek.normal_rain_7d_mm_range[0]}–{thisWeek.normal_rain_7d_mm_range[1]} mm
            </span>
            <span>
              Normal NDVI: {thisWeek.normal_ndvi_range[0]}–{thisWeek.normal_ndvi_range[1]}
            </span>
          </div>
        </section>
      )}

      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
            <CloudRain className="h-3.5 w-3.5" />
            <span>Latest check</span>
          </h4>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onRunWatch()}
            data-testid="run-watch-btn"
            className="btn-outline h-7.5 px-3 text-[11px]"
          >
            {busy ? "..." : "Run check"}
          </button>
        </div>

        {!latestInd ? (
          <p className="text-[12px]" style={{ color: "var(--text-muted)" }}>
            No daily observation recorded yet.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2 text-[12px]">
            <div className="surface-subtle p-3 space-y-1">
              <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>7-day rain</p>
              <p className="font-medium tabular-nums" style={{ color: "var(--text-primary)" }}>
                {latestInd.rain_7d_mm !== null ? `${latestInd.rain_7d_mm} mm` : "no_data"}
              </p>
              <ConfidenceDot level={latestInd.weather_confidence} compact />
            </div>
            <div className="surface-subtle p-3 space-y-1">
              <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>Satellite NDVI</p>
              <p className="font-medium tabular-nums" style={{ color: "var(--text-primary)" }}>
                {latestInd.vegetation_status === "no_data" || !latestInd.ndvi_range
                  ? "no_data (cloudy)"
                  : `${latestInd.ndvi_range[0]}–${latestInd.ndvi_range[1]}`}
              </p>
              <ConfidenceDot level={latestInd.satellite_confidence} compact />
            </div>
          </div>
        )}
      </section>

      <section className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
        <h4 className="text-[11px] font-medium uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
          Alerts ({watchAlerts.length})
        </h4>

        <div className="flex flex-wrap gap-1.5">
          {ALERT_TYPES.map((at) => {
            const isMuted = muted.has(at.id);
            return (
              <button
                key={at.id}
                type="button"
                onClick={() => void onToggleMute(at.id)}
                className={`pill-chip inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium ${
                  isMuted ? "opacity-55 line-through" : ""
                }`}
              >
                {isMuted && <BellOff className="h-3 w-3" />}
                <span>{at.label}</span>
              </button>
            );
          })}
        </div>

        {watchAlerts.length === 0 ? (
          <p className="text-[12px]" style={{ color: "var(--text-muted)" }}>
            No active watch alerts for this plot.
          </p>
        ) : (
          <div className="space-y-2">
            {watchAlerts.map((ev) => (
              <div
                key={ev.id}
                className="rounded-xl p-3 space-y-2 text-[12px]"
                style={{ backgroundColor: "var(--warn-soft)" }}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium" style={{ color: "var(--warn)" }}>{ev.title}</p>
                  <span className="text-[10px] tabular-nums" style={{ color: "var(--text-muted)" }}>
                    {String(ev.payload?.observed_date || ev.created_at.slice(0, 10))}
                  </span>
                </div>
                <p className="leading-relaxed" style={{ color: "var(--text-primary)" }}>{ev.message}</p>
                <div className="flex items-center gap-1.5">
                  <ListenButton
                    compact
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
                    className="btn-ghost inline-flex h-7.5 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium"
                    style={{ color: "var(--accent)" }}
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>{dict.watch.whyAlert}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-[11px] font-medium uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
            Season activity ({activities.length})
          </h4>
          <button
            type="button"
            onClick={onOpenActivityModal}
            className="btn-outline inline-flex h-7.5 items-center gap-1 px-3 text-[11px]"
          >
            <CalendarPlus className="h-3 w-3" />
            <span>Log</span>
          </button>
        </div>

        {activities.length === 0 ? (
          <p className="text-[12px]" style={{ color: "var(--text-muted)" }}>
            Log planting date or inputs to track exact crop stages.
          </p>
        ) : (
          <div className="space-y-1.5">
            {activities.map((a) => (
              <div key={a.id} className="surface-subtle px-3 py-2 text-[12px]">
                <div className="flex items-center justify-between font-medium" style={{ color: "var(--text-primary)" }}>
                  <span className="capitalize">
                    {a.activity_type} · {a.crop}
                  </span>
                  <span className="text-[11px] tabular-nums" style={{ color: "var(--text-muted)" }}>
                    {a.activity_date}
                  </span>
                </div>
                {(a.input_type || a.amount || a.notes) && (
                  <p className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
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
