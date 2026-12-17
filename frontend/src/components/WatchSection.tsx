"use client";

import Link from "next/link";
import { useState } from "react";
import {
  AlertTriangle,
  Bell,
  BellOff,
  CalendarDays,
  CloudRain,
  Leaf,
  MessageCircleQuestion,
  PlusCircle,
  RefreshCw,
} from "lucide-react";
import { useApp } from "./AppContext";
import { ConfidenceBadge } from "./ConfidenceBadge";
import { DemoGuidanceBanner } from "./DemoGuidanceBanner";
import { ListenButton } from "./ListenButton";
import { VoiceOrTextInput } from "./VoiceOrTextInput";
import type {
  ActivityType,
  PlotEvent,
  PlotIndicator,
  Season,
  SeasonActivity,
  ThisWeekSummary,
  WatchAlertType,
} from "@/lib/types";

interface WatchSectionProps {
  plotId: string;
  season: Season;
  defaultCrop: string;
  initialThisWeek: ThisWeekSummary | null;
  initialActivities: SeasonActivity[];
  initialIndicators: PlotIndicator[];
  initialEvents: PlotEvent[];
  initialMutedTypes: WatchAlertType[];
}

const ALERT_TYPES: WatchAlertType[] = ["dry_spell", "heavy_rain", "vegetation_drop"];

export function WatchSection({
  plotId,
  season,
  defaultCrop,
  initialThisWeek,
  initialActivities,
  initialIndicators,
  initialEvents,
  initialMutedTypes,
}: WatchSectionProps) {
  const { dict, language } = useApp();

  const [thisWeek, setThisWeek] = useState<ThisWeekSummary | null>(initialThisWeek);
  const [activities, setActivities] = useState<SeasonActivity[]>(initialActivities);
  const [indicators, setIndicators] = useState<PlotIndicator[]>(initialIndicators);
  const [events, setEvents] = useState<PlotEvent[]>(initialEvents);
  const [mutedTypes, setMutedTypes] = useState<WatchAlertType[]>(initialMutedTypes);

  const [runningWatch, setRunningWatch] = useState(false);
  const [savingActivity, setSavingActivity] = useState(false);
  const [pushPerm, setPushPerm] = useState<string>(
    typeof window !== "undefined" && "Notification" in window ? Notification.permission : "default"
  );

  // Activity form state
  const [actCrop, setActCrop] = useState(defaultCrop || "tef");
  const [actType, setActType] = useState<ActivityType>("planting");
  const [plantingDate, setPlantingDate] = useState(
    initialThisWeek?.planting_date || new Date().toISOString().slice(0, 10)
  );
  const [inputType, setInputType] = useState("");
  const [amount, setAmount] = useState("");
  const [actDate, setActDate] = useState(new Date().toISOString().slice(0, 10));

  const latestIndicator = indicators[0] || null;
  const watchAlerts = events.filter((e) =>
    ["dry_spell", "heavy_rain", "vegetation_drop"].includes(e.event_type)
  );

  const alertTypeLabel = (t: WatchAlertType) => {
    if (t === "dry_spell") return dict.watch.typeDrySpell;
    if (t === "heavy_rain") return dict.watch.typeHeavyRain;
    return dict.watch.typeVegDrop;
  };

  const refreshWatchState = async () => {
    const res = await fetch(`/api/plots/${plotId}/watch?lang=${language}`, { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as {
        this_week: ThisWeekSummary;
        indicators: PlotIndicator[];
        events: PlotEvent[];
        muted_alert_types: WatchAlertType[];
      };
      setThisWeek(data.this_week);
      setIndicators(data.indicators || []);
      setEvents(data.events || []);
      setMutedTypes(data.muted_alert_types || []);
    }
  };

  const handleLogActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingActivity) return;
    setSavingActivity(true);
    try {
      const res = await fetch(`/api/plots/${plotId}/activities`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          season,
          year: new Date().getFullYear(),
          crop: actCrop.trim() || defaultCrop || "tef",
          planting_date: plantingDate || null,
          activity_type: actType,
          input_type: inputType.trim(),
          amount: amount.trim(),
          activity_date: actDate,
          notes: "",
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { activity: SeasonActivity };
        setActivities((prev) => [data.activity, ...prev]);
        setInputType("");
        setAmount("");
        await refreshWatchState();
      }
    } finally {
      setSavingActivity(false);
    }
  };

  const handleRunWatch = async () => {
    setRunningWatch(true);
    try {
      const res = await fetch(`/api/plots/${plotId}/watch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "daily", language }),
      });
      if (res.ok) {
        const data = (await res.json()) as { alertsCreated: PlotEvent[] };
        await refreshWatchState();
        if (
          data.alertsCreated?.length > 0 &&
          typeof window !== "undefined" &&
          "Notification" in window &&
          Notification.permission === "granted"
        ) {
          const first = data.alertsCreated[0];
          new Notification(first.title, { body: first.message });
        }
      }
    } finally {
      setRunningWatch(false);
    }
  };

  const handleToggleMute = async (t: WatchAlertType) => {
    const next = mutedTypes.includes(t)
      ? mutedTypes.filter((x) => x !== t)
      : [...mutedTypes, t];
    setMutedTypes(next);
    await fetch(`/api/plots/${plotId}/watch`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ muted_alert_types: next }),
    });
  };

  const handleEnablePush = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    const perm = await Notification.requestPermission();
    setPushPerm(perm);
  };

  return (
    <div className="space-y-4">
      {/* 1. "This Week" Card */}
      <section
        data-testid="this-week-card"
        className="rounded-2xl border border-stone-200 bg-white overflow-hidden shadow-xs"
      >
        {thisWeek && <DemoGuidanceBanner validated={thisWeek.validated} />}
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-base font-extrabold text-stone-900">
              <CalendarDays className="h-5 w-5 text-emerald-700" />
              <span>{dict.watch.thisWeekTitle}</span>
            </h2>
            {thisWeek && <ListenButton text={`${thisWeek.stage_label}. ${thisWeek.next_action}`} />}
          </div>

          {thisWeek && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-1.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-1 font-extrabold text-emerald-950">
                <span>
                  {thisWeek.crop.toUpperCase()} · {thisWeek.stage_label}
                </span>
                {thisWeek.days_after_planting !== null && (
                  <span className="rounded-full bg-white px-2 py-0.5 text-[11px] border border-emerald-200">
                    {thisWeek.days_after_planting} {dict.watch.daysAfterPlanting}
                  </span>
                )}
              </div>
              <p className="text-stone-800">
                <span className="font-bold">{dict.watch.nextActionLabel}:</span>{" "}
                {thisWeek.next_action}
              </p>
            </div>
          )}

          {latestIndicator && (
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 space-y-1">
                <div className="flex items-center gap-1 font-bold text-stone-700">
                  <CloudRain className="h-3.5 w-3.5 text-sky-700" />
                  <span>{dict.watch.rainIndicator}</span>
                </div>
                <p className="font-extrabold text-stone-900">
                  {latestIndicator.rain_7d_mm !== null
                    ? `${latestIndicator.rain_7d_mm} mm`
                    : dict.watch.noData}
                </p>
                <ConfidenceBadge confidence={latestIndicator.weather_confidence} />
              </div>

              <div className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 space-y-1">
                <div className="flex items-center gap-1 font-bold text-stone-700">
                  <Leaf className="h-3.5 w-3.5 text-emerald-700" />
                  <span>{dict.watch.vegIndicator}</span>
                </div>
                <p className="font-extrabold text-stone-900">
                  {latestIndicator.vegetation_status === "no_data" || !latestIndicator.ndvi_range
                    ? dict.watch.noData
                    : `NDVI ${latestIndicator.ndvi_range[0]}–${latestIndicator.ndvi_range[1]}`}
                </p>
                <ConfidenceBadge confidence={latestIndicator.satellite_confidence} />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 2. Season Activity Log */}
      <section
        data-testid="activity-log-card"
        className="rounded-2xl border border-stone-200 bg-white p-4 space-y-3"
      >
        <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-stone-900">
          <PlusCircle className="h-4 w-4 text-emerald-700" />
          <span>{dict.watch.activityLogTitle}</span>
        </h2>

        <form onSubmit={handleLogActivity} className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-stone-700">
                {dict.watch.cropLabel}
              </label>
              <select
                value={actCrop}
                onChange={(e) => setActCrop(e.target.value)}
                data-testid="activity-crop-select"
                className="w-full min-h-[42px] rounded-xl border border-stone-300 bg-stone-50 px-2.5 text-sm"
              >
                <option value="tef">Tef</option>
                <option value="wheat">Wheat</option>
                <option value="maize">Maize</option>
                <option value="sorghum">Sorghum</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-stone-700">
                {dict.watch.activityType}
              </label>
              <select
                value={actType}
                onChange={(e) => setActType(e.target.value as ActivityType)}
                data-testid="activity-type-select"
                className="w-full min-h-[42px] rounded-xl border border-stone-300 bg-stone-50 px-2.5 text-sm"
              >
                <option value="planting">Planting</option>
                <option value="fertilizer">Fertilizer</option>
                <option value="weeding">Weeding</option>
                <option value="compost">Compost</option>
                <option value="irrigation">Irrigation</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-stone-700">
                {dict.watch.plantingDate}
              </label>
              <input
                type="date"
                value={plantingDate}
                onChange={(e) => setPlantingDate(e.target.value)}
                data-testid="activity-planting-date"
                className="w-full min-h-[42px] rounded-xl border border-stone-300 bg-stone-50 px-2.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-stone-700">
                {dict.watch.activityDate}
              </label>
              <input
                type="date"
                value={actDate}
                onChange={(e) => setActDate(e.target.value)}
                data-testid="activity-date-input"
                className="w-full min-h-[42px] rounded-xl border border-stone-300 bg-stone-50 px-2.5 text-xs"
              />
            </div>
          </div>

          <VoiceOrTextInput
            label={dict.watch.inputType}
            value={inputType}
            onChange={setInputType}
            hintKey="inputs_used"
            placeholder="NPS, Urea, Compost..."
            testId="activity-input-type"
          />

          <div>
            <label className="block text-[11px] font-bold text-stone-700">
              {dict.watch.inputAmount}
            </label>
            <input
              type="text"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="50 kg"
              data-testid="activity-amount-input"
              className="w-full min-h-[42px] rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={savingActivity}
            data-testid="save-activity-btn"
            className="min-h-[44px] w-full rounded-xl bg-emerald-800 px-3 text-xs font-extrabold text-white"
          >
            {savingActivity ? dict.app.loading : dict.watch.saveActivity}
          </button>
        </form>

        {activities.length === 0 ? (
          <p className="text-xs text-stone-500">{dict.watch.noActivities}</p>
        ) : (
          <div className="space-y-1.5 border-t border-stone-200 pt-2.5">
            {activities.slice(0, 5).map((a) => (
              <div
                key={a.id}
                data-testid={`activity-item-${a.id}`}
                className="flex items-center justify-between rounded-xl bg-stone-50 px-3 py-2 text-xs"
              >
                <span className="font-bold text-stone-800">
                  {a.activity_date} · {a.crop} ({a.activity_type})
                </span>
                <span className="text-stone-600">
                  {[a.input_type, a.amount].filter(Boolean).join(" · ") || a.planting_date || ""}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Watch Alert Feed & Mute Controls */}
      <section
        data-testid="watch-alerts-card"
        className="rounded-2xl border border-stone-200 bg-white p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-stone-900">
            <AlertTriangle className="h-4 w-4 text-amber-700" />
            <span>{dict.watch.alertsTitle}</span>
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleEnablePush()}
              data-testid="enable-push-btn"
              className="flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-300 bg-stone-50 px-2.5 text-[11px] font-bold text-stone-800"
            >
              <Bell className="h-3.5 w-3.5" />
              <span>{pushPerm === "granted" ? dict.watch.pushEnabled : dict.watch.enablePush}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleRunWatch()}
              disabled={runningWatch}
              data-testid="run-watch-btn"
              className="flex min-h-[38px] items-center gap-1 rounded-xl bg-amber-700 px-3 text-[11px] font-extrabold text-white"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${runningWatch ? "animate-spin" : ""}`} />
              <span>{dict.watch.runCheck}</span>
            </button>
          </div>
        </div>

        {/* Mute alert types */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="font-bold text-stone-600">{dict.watch.muteLabel}:</span>
          {ALERT_TYPES.map((t) => {
            const isMuted = mutedTypes.includes(t);
            return (
              <button
                key={t}
                type="button"
                onClick={() => void handleToggleMute(t)}
                data-testid={`mute-btn-${t}`}
                className={`inline-flex min-h-[32px] items-center gap-1 rounded-full border px-2.5 font-bold ${
                  isMuted
                    ? "border-stone-700 bg-stone-800 text-white"
                    : "border-stone-300 bg-stone-50 text-stone-700"
                }`}
              >
                <BellOff className="h-3 w-3" />
                <span>{alertTypeLabel(t)}</span>
              </button>
            );
          })}
        </div>

        {watchAlerts.length === 0 ? (
          <p className="text-xs text-stone-500">{dict.watch.noAlerts}</p>
        ) : (
          <div className="space-y-2.5">
            {watchAlerts.map((evt) => {
              const voicePath = evt.payload?.voice_audio_path
                ? String(evt.payload.voice_audio_path)
                : null;
              return (
                <div
                  key={evt.id}
                  data-testid={`watch-alert-${evt.id}`}
                  className="rounded-xl border border-amber-300 bg-amber-50/80 p-3 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-amber-950">{evt.title}</span>
                    <span className="rounded-full bg-white border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                      {String(evt.payload?.observed_date || evt.created_at.slice(0, 10))}
                    </span>
                  </div>
                  <p className="text-stone-800 leading-relaxed">{evt.message}</p>
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <ListenButton
                      text={evt.message}
                      audioUrl={voicePath ? `/api/media/${voicePath}` : null}
                    />
                    <Link
                      href={`/plots/${plotId}/explain?alertId=${encodeURIComponent(evt.id)}`}
                      data-testid={`why-alert-${evt.id}`}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-emerald-800 px-3 text-xs font-bold text-white"
                    >
                      <MessageCircleQuestion className="h-4 w-4" />
                      <span>{dict.watch.whyAlert}</span>
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
