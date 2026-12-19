"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  RefreshCw,
  MessageCircleQuestion,
  Wheat,
  Check,
  AlertCircle,
  Eye,
  Pencil,
  Flag,
  MapPin,
  Sprout,
  Layers,
  Sparkles,
  TrendingUp,
  Coins,
} from "lucide-react";
import { AdviceFeedbackCard } from "@/components/AdviceFeedbackCard";
import { ChannelLinkCard } from "@/components/ChannelLinkCard";
import { SoilCalibrationCard } from "@/components/SoilCalibrationCard";
import { WatchSection } from "@/components/WatchSection";
import { useApp } from "@/components/AppContext";
import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { DemoGuidanceBanner } from "@/components/DemoGuidanceBanner";
import { ListenButton } from "@/components/ListenButton";
import { getGeometryCentroid } from "@/lib/geo";
import type {
  ChannelLink,
  Confidence,
  PhotoCues,
  Plot,
  PlotEvent,
  PlotIndicator,
  PlotMedia,
  PredictionLog,
  Season,
  SeasonActivity,
  SeasonPlan,
  SoilCalibration,
  SoilSnapshot,
  ThisWeekSummary,
} from "@/lib/types";

const COLOUR_OPTIONS = ["Dark brown", "Reddish brown", "Dark grey / black", "Light brown / sandy"];
const SURFACE_OPTIONS = ["Crumbly / tilled", "Slightly crusted", "Cloddy / cracking", "Hard / compacted"];
const EROSION_OPTIONS = ["None visible", "Mild sheet wash", "Rills or gullies", "Surface cracks when dry"];

function withCurrentOption(options: string[], current: string): string[] {
  if (!current || options.includes(current)) return options;
  return [current, ...options];
}

export default function PlotDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { dict, language } = useApp();
  const router = useRouter();

  const [plot, setPlot] = useState<Plot | null>(null);
  const [snapshot, setSnapshot] = useState<SoilSnapshot | null>(null);
  const [plan, setPlan] = useState<SeasonPlan | null>(null);
  const [media, setMedia] = useState<PlotMedia[]>([]);
  const [season, setSeason] = useState<Season>("Meher");

  const [loading, setLoading] = useState(true);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);
  const [fetchingSnapshot, setFetchingSnapshot] = useState(false);
  const [generatingPlan, setGeneratingPlan] = useState(false);

  const [cues, setCues] = useState<PhotoCues>({
    indicative: true,
    colour: "Dark brown",
    surface_condition: "Crumbly / tilled",
    erosion_signs: "None visible",
    confidence: "low",
  });
  const [savingCues, setSavingCues] = useState(false);
  const [cuesSaved, setCuesSaved] = useState(false);

  // Agent edit & needs-visit state
  const [showEditPanel, setShowEditPanel] = useState(false);
  const [editPlotName, setEditPlotName] = useState("");
  const [editAreaHa, setEditAreaHa] = useState("");
  const [editLastCrop, setEditLastCrop] = useState("");
  const [editInputsUsed, setEditInputsUsed] = useState("");
  const [editProblems, setEditProblems] = useState("");
  const [editFarmerName, setEditFarmerName] = useState("");
  const [editVillage, setEditVillage] = useState("");
  const [visitNote, setVisitNote] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [thisWeek, setThisWeek] = useState<ThisWeekSummary | null>(null);
  const [activities, setActivities] = useState<SeasonActivity[]>([]);
  const [indicators, setIndicators] = useState<PlotIndicator[]>([]);
  const [events, setEvents] = useState<PlotEvent[]>([]);
  const [channelLinks, setChannelLinks] = useState<ChannelLink[]>([]);
  const [calibrations, setCalibrations] = useState<SoilCalibration[]>([]);
  const [predictions, setPredictions] = useState<PredictionLog[]>([]);

  const fetchSnapshot = useCallback(
    async (force = false) => {
      setFetchingSnapshot(true);
      setSnapshotError(null);
      try {
        const res = await fetch(`/api/plots/${id}/snapshot`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ force }),
        });
        if (!res.ok) {
          setSnapshotError(dict.snapshot.errorBanner);
          return null;
        }
        const data = (await res.json()) as { snapshot: SoilSnapshot };
        setSnapshot(data.snapshot);
        if (data.snapshot.photo_cues) setCues(data.snapshot.photo_cues);
        return data.snapshot;
      } catch {
        setSnapshotError(dict.snapshot.errorBanner);
        return null;
      } finally {
        setFetchingSnapshot(false);
      }
    },
    [id, dict.snapshot.errorBanner]
  );

  const generatePlan = useCallback(
    async (targetSeason: Season) => {
      setGeneratingPlan(true);
      try {
        const res = await fetch(`/api/plots/${id}/plan`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            season: targetSeason,
            year: new Date().getFullYear(),
            language,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            plan: SeasonPlan;
            prediction?: PredictionLog;
          };
          setPlan(data.plan);
          if (data.prediction) {
            setPredictions((prev) => [data.prediction!, ...prev]);
          }
        }
      } finally {
        setGeneratingPlan(false);
      }
    },
    [id, language]
  );

  const handleRefreshSnapshot = async () => {
    const updated = await fetchSnapshot(true);
    if (updated) {
      await generatePlan(season);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/plots/${id}?lang=${language}`, { cache: "no-store" });
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as {
          plot: Plot;
          snapshot: SoilSnapshot | null;
          plan: SeasonPlan | null;
          media: PlotMedia[];
          activities?: SeasonActivity[];
          indicators?: PlotIndicator[];
          events?: PlotEvent[];
          this_week?: ThisWeekSummary | null;
          channel_links?: ChannelLink[];
          calibrations?: SoilCalibration[];
          predictions?: PredictionLog[];
        };
        if (!active) return;
        setPlot(data.plot);
        setThisWeek(data.this_week ?? null);
        setActivities(data.activities || []);
        setIndicators(data.indicators || []);
        setEvents(data.events || []);
        setChannelLinks(data.channel_links || []);
        setCalibrations(data.calibrations || []);
        setPredictions(data.predictions || []);
        setEditPlotName(data.plot.name);
        setEditAreaHa(String(data.plot.area_ha));
        setEditLastCrop(data.plot.last_crop || "");
        setEditInputsUsed(data.plot.inputs_used || "");
        setEditProblems(data.plot.problems || "");
        setEditFarmerName(data.plot.farmer_name || "");
        setEditVillage(data.plot.village_or_woreda || "");
        setVisitNote(data.plot.needs_visit_note || "");
        setMedia(data.media || []);

        let activeSnap = data.snapshot;
        if (activeSnap) {
          setSnapshot(activeSnap);
          if (activeSnap.photo_cues) setCues(activeSnap.photo_cues);
        } else {
          activeSnap = await fetchSnapshot(false);
        }

        if (data.plan) {
          setPlan(data.plan);
          setSeason(data.plan.season);
        } else {
          await generatePlan("Meher");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [id, router, fetchSnapshot, generatePlan, language]);

  const handleSaveCues = async () => {
    setSavingCues(true);
    setCuesSaved(false);
    try {
      const res = await fetch(`/api/plots/${id}/snapshot`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cues),
      });
      if (res.ok) {
        const data = (await res.json()) as { snapshot: SoilSnapshot };
        setSnapshot(data.snapshot);
        setCuesSaved(true);
        await generatePlan(season);
      }
    } finally {
      setSavingCues(false);
    }
  };

  const handleToggleNeedsVisit = async () => {
    if (!plot) return;
    setSavingEdit(true);
    try {
      const nextFlag = !plot.needs_visit;
      const res = await fetch(`/api/plots/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          needs_visit: nextFlag,
          needs_visit_note: nextFlag ? visitNote.trim() || null : null,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { plot: Plot };
        setPlot(data.plot);
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSavePlotAndFarmer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plot) return;
    const areaNum = parseFloat(editAreaHa);
    if (Number.isNaN(areaNum) || areaNum <= 0) return;
    setSavingEdit(true);
    try {
      const [plotRes, farmerRes] = await Promise.all([
        fetch(`/api/plots/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: editPlotName,
            area_ha: areaNum,
            last_crop: editLastCrop,
            inputs_used: editInputsUsed,
            problems: editProblems,
          }),
        }),
        plot.farmer_id && editFarmerName.trim()
          ? fetch(`/api/farmers/${plot.farmer_id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                name: editFarmerName.trim(),
                village_or_woreda: editVillage.trim(),
              }),
            })
          : Promise.resolve(null),
      ]);

      if (plotRes.ok) {
        const pData = (await plotRes.json()) as { plot: Plot };
        let nextPlot = pData.plot;
        if (farmerRes && farmerRes.ok) {
          const fData = (await farmerRes.json()) as {
            farmer: { name: string; village_or_woreda: string };
          };
          nextPlot = {
            ...nextPlot,
            farmer_name: fData.farmer.name,
            village_or_woreda: fData.farmer.village_or_woreda,
          };
        }
        setPlot(nextPlot);
        setShowEditPanel(false);
        await generatePlan(season);
      }
    } finally {
      setSavingEdit(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-32 rounded-3xl bg-emerald-900/15" />
        <div className="grid grid-cols-2 gap-2.5">
          <div className="h-13 rounded-2xl bg-emerald-900/15" />
          <div className="h-13 rounded-2xl bg-amber-900/10" />
        </div>
        <div className="h-56 rounded-2xl bg-white border border-[#e5dfd0]" />
      </div>
    );
  }

  if (!plot) {
    return (
      <div className="soily-card p-6 text-center text-sm font-semibold text-stone-600">
        Plot not found.
      </div>
    );
  }

  const soilPhoto = media.find((m) => m.kind === "soil_photo" && m.storage_path);
  const voiceAnswers = media.filter((m) => m.kind === "voice_answer");
  const centroid = getGeometryCentroid(plot.geometry);
  const propKeys = [
    "ph",
    "organic_carbon",
    "texture",
    "clay",
    "sand",
    "silt",
    "nitrogen",
    "phosphorus",
    "potassium",
  ] as const;

  const snapshotSpeechText = snapshot
    ? `${plot.name}. Soil pH ${snapshot.properties.ph?.value ?? "unknown"} (${snapshot.properties.ph?.confidence ?? "low"} confidence). Organic carbon ${snapshot.properties.organic_carbon?.value ?? "unknown"} ${snapshot.properties.organic_carbon?.unit ?? ""}. Texture ${snapshot.properties.texture?.value ?? "unknown"}.`
    : "";

  const topCropDisplayName = plan?.ranked_options?.[0]?.display_name || plan?.crop || "";
  const planSpeechText = plan
    ? `${plan.season} ${plan.year}. ${dict.plan.topPick}: ${topCropDisplayName}. ${plan.recommendations[0]?.text ?? ""} ${plan.recommendations[0]?.reason ?? ""}`
    : "";

  return (
    <div className="space-y-4">
      {/* Plot Hero Card */}
      <div className="soily-card overflow-hidden">
        <div className="bg-gradient-to-br from-[#123826] via-[#1a5338] to-[#246a47] p-4 text-white">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <Link
                href="/"
                className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl bg-white/12 text-white ring-1 ring-white/15 transition hover:bg-white/20"
              >
                <ArrowLeft className="h-4.5 w-4.5" />
              </Link>
              <div className="min-w-0">
                <h1 className="text-lg font-extrabold tracking-tight leading-snug text-white">
                  {plot.name}
                </h1>
                <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs font-medium text-emerald-100/90">
                  <span>{plot.farmer_name}</span>
                  {plot.village_or_woreda && (
                    <>
                      <span>·</span>
                      <span>{plot.village_or_woreda}</span>
                    </>
                  )}
                </p>
              </div>
            </div>

            <span className="shrink-0 rounded-xl bg-lime-300 px-2.5 py-1 text-xs font-extrabold text-[#123826] tabular-nums shadow-xs">
              {plot.area_ha} {dict.home.areaUnit}
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-emerald-100/90">
            <span className="inline-flex items-center gap-1 rounded-full bg-black/20 px-2.5 py-1 font-mono">
              <MapPin className="h-3 w-3 text-lime-300" />
              <span>
                {centroid.lat.toFixed(4)}, {centroid.lon.toFixed(4)}
              </span>
            </span>
            {plot.needs_visit && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/90 px-2.5 py-1 font-extrabold text-white">
                <Flag className="h-3 w-3" />
                <span>{dict.home.needsVisitBadge}</span>
              </span>
            )}
          </div>
        </div>

        {/* Quick Action Bar */}
        <div className="grid grid-cols-2 gap-2.5 bg-white p-3">
          <Link
            href={`/plots/${id}/explain`}
            data-testid="goto-explain-btn"
            className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-[#1a5338] px-3 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#123826] active:scale-[0.98]"
          >
            <MessageCircleQuestion className="h-4.5 w-4.5 text-lime-300 shrink-0" />
            <span className="truncate">{dict.plan.askWhyBtn}</span>
          </Link>
          <Link
            href={`/plots/${id}/harvest`}
            data-testid="goto-harvest-btn"
            className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-extrabold text-amber-950 transition hover:bg-amber-100 active:scale-[0.98]"
          >
            <Wheat className="h-4.5 w-4.5 text-amber-700 shrink-0" />
            <span className="truncate">{dict.plan.recordHarvestBtn}</span>
          </Link>
        </div>
      </div>

      {/* Quick Jump Navigation */}
      <div className="flex gap-1.5 overflow-x-auto pb-0.5 text-[11px] font-extrabold">
        {[
          { href: "#section-snapshot", label: dict.snapshot.title },
          { href: "#section-plan", label: dict.plan.title },
          { href: "#section-watch", label: dict.watch.thisWeekTitle },
          { href: "#section-calibration", label: dict.learning.calibrationTitle },
        ].map((item) => (
          <a
            key={item.href}
            href={item.href}
            className="shrink-0 rounded-full border border-[#e5dfd0] bg-white px-3 py-1.5 text-stone-700 shadow-2xs transition hover:border-[#1a5338] hover:text-[#123826]"
          >
            {item.label}
          </a>
        ))}
      </div>

      {/* Agent Tools */}
      <section className="soily-card p-3.5 space-y-2.5">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowEditPanel((v) => !v)}
            data-testid="edit-plot-farmer-btn"
            className={`flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
              showEditPanel
                ? "border-[#1a5338] bg-emerald-50 text-[#123826]"
                : "border-[#e5dfd0] bg-[#faf8f3] text-stone-800 hover:bg-stone-100"
            }`}
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>{dict.agent.editDetails}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleRefreshSnapshot()}
            disabled={fetchingSnapshot || generatingPlan}
            data-testid="rerun-soil-plan-btn"
            className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#e5dfd0] bg-[#faf8f3] px-3 text-xs font-bold text-stone-800 transition hover:bg-stone-100"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${fetchingSnapshot ? "animate-spin" : ""}`} />
            <span>{dict.agent.rerunSnapshotPlan}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleToggleNeedsVisit()}
            disabled={savingEdit}
            data-testid="needs-visit-btn"
            className={`flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
              plot.needs_visit
                ? "border-rose-700 bg-rose-700 text-white"
                : "border-rose-200 bg-rose-50 text-rose-900 hover:bg-rose-100"
            }`}
          >
            <Flag className="h-3.5 w-3.5" />
            <span>
              {plot.needs_visit ? dict.agent.clearNeedsVisit : dict.agent.markNeedsVisit}
            </span>
          </button>
        </div>

        {!plot.needs_visit && (
          <input
            type="text"
            value={visitNote}
            onChange={(e) => setVisitNote(e.target.value)}
            placeholder={dict.agent.visitNotePlaceholder}
            data-testid="needs-visit-note-input"
            className="soily-input w-full min-h-[38px] px-3 text-xs"
          />
        )}

        {plot.needs_visit && plot.needs_visit_note && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-900">
            {dict.home.needsVisitBadge}: {plot.needs_visit_note}
          </p>
        )}

        {showEditPanel && (
          <form onSubmit={handleSavePlotAndFarmer} className="space-y-2.5 border-t border-[#e5dfd0] pt-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-stone-700">
                  {dict.register.farmerName}
                </label>
                <input
                  type="text"
                  value={editFarmerName}
                  onChange={(e) => setEditFarmerName(e.target.value)}
                  data-testid="edit-farmer-name"
                  className="soily-input w-full min-h-[40px] px-2.5 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-stone-700">
                  {dict.register.villageOrWoreda}
                </label>
                <input
                  type="text"
                  value={editVillage}
                  onChange={(e) => setEditVillage(e.target.value)}
                  data-testid="edit-farmer-village"
                  className="soily-input w-full min-h-[40px] px-2.5 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-stone-700">
                  {dict.register.plotName}
                </label>
                <input
                  type="text"
                  required
                  value={editPlotName}
                  onChange={(e) => setEditPlotName(e.target.value)}
                  data-testid="edit-plot-name"
                  className="soily-input w-full min-h-[40px] px-2.5 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-stone-700">
                  {dict.register.areaLabel}
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={editAreaHa}
                  onChange={(e) => setEditAreaHa(e.target.value)}
                  data-testid="edit-plot-area"
                  className="soily-input w-full min-h-[40px] px-2.5 text-sm tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-stone-700">
                {dict.register.qLastCrop}
              </label>
              <input
                type="text"
                value={editLastCrop}
                onChange={(e) => setEditLastCrop(e.target.value)}
                data-testid="edit-plot-last-crop"
                className="soily-input w-full min-h-[40px] px-2.5 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-stone-700">
                  {dict.register.qInputsUsed}
                </label>
                <input
                  type="text"
                  value={editInputsUsed}
                  onChange={(e) => setEditInputsUsed(e.target.value)}
                  className="soily-input w-full min-h-[40px] px-2.5 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-stone-700">
                  {dict.register.qProblems}
                </label>
                <input
                  type="text"
                  value={editProblems}
                  onChange={(e) => setEditProblems(e.target.value)}
                  className="soily-input w-full min-h-[40px] px-2.5 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingEdit}
              data-testid="save-plot-farmer-btn"
              className="min-h-[44px] w-full rounded-xl bg-[#1a5338] px-3 text-xs font-extrabold text-white"
            >
              {savingEdit ? dict.app.loading : dict.agent.saveChanges}
            </button>
          </form>
        )}
      </section>

      {/* Phase 1 Registered Field Answers */}
      {(plot.last_crop || plot.inputs_used || plot.problems || voiceAnswers.length > 0) && (
        <section
          data-testid="registered-context-card"
          className="soily-card p-4 space-y-2.5 text-xs"
        >
          <h2 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-stone-500">
            <Sprout className="h-3.5 w-3.5 text-emerald-700" />
            <span>{dict.register.registeredContextTitle}</span>
          </h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {plot.last_crop && (
              <div className="soily-card-subtle p-2.5">
                <p className="text-[10px] font-bold uppercase text-stone-500">
                  {dict.register.qLastCrop}
                </p>
                <p className="mt-0.5 font-extrabold text-stone-900">{plot.last_crop}</p>
              </div>
            )}
            {plot.inputs_used && (
              <div className="soily-card-subtle p-2.5">
                <p className="text-[10px] font-bold uppercase text-stone-500">
                  {dict.register.qInputsUsed}
                </p>
                <p className="mt-0.5 font-extrabold text-stone-900">{plot.inputs_used}</p>
              </div>
            )}
            {plot.problems && (
              <div className="soily-card-subtle p-2.5">
                <p className="text-[10px] font-bold uppercase text-stone-500">
                  {dict.register.qProblems}
                </p>
                <p className="mt-0.5 font-extrabold text-stone-900">{plot.problems}</p>
              </div>
            )}
          </div>
          {voiceAnswers.some((v) => v.storage_path) && (
            <div className="flex flex-wrap gap-2 pt-1">
              {voiceAnswers
                .filter((v) => v.storage_path)
                .map((v) => (
                  <audio
                    key={v.id}
                    controls
                    preload="none"
                    src={`/api/media/${v.storage_path}`}
                    className="h-8 max-w-full"
                  />
                ))}
            </div>
          )}
        </section>
      )}

      {/* M3: Soil Snapshot */}
      <section
        id="section-snapshot"
        data-testid="soil-snapshot-card"
        className="soily-card p-4 space-y-3.5"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-emerald-100 text-[#123826]">
                <Layers className="h-4 w-4" />
              </span>
              <h2 className="text-base font-extrabold tracking-tight text-stone-900">
                {dict.snapshot.title}
              </h2>
            </div>
            <p className="mt-1 text-xs font-medium text-stone-500">
              {dict.snapshot.depthLabel}
              {snapshot ? ` · ${dict.snapshot.sourceLabel}: ${snapshot.source}` : ""}
            </p>
            <p className="text-[11px] font-mono text-stone-400">
              {dict.snapshot.coordLabel}: {centroid.lat.toFixed(4)}, {centroid.lon.toFixed(4)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {snapshot && <ListenButton text={snapshotSpeechText} />}
            <button
              type="button"
              onClick={handleRefreshSnapshot}
              disabled={fetchingSnapshot}
              data-testid="refresh-snapshot-btn"
              className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#d6d0c2] bg-[#faf8f3] px-3 text-xs font-bold text-stone-800 transition hover:bg-stone-100"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${fetchingSnapshot ? "animate-spin" : ""}`} />
              <span>{dict.snapshot.refresh}</span>
            </button>
          </div>
        </div>

        {snapshotError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-semibold text-rose-900"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{snapshotError}</span>
            </div>
            <button
              type="button"
              onClick={() => fetchSnapshot(true)}
              className="min-h-[36px] rounded-lg bg-rose-700 px-3 text-xs font-bold text-white"
            >
              {dict.app.retry}
            </button>
          </div>
        )}

        {snapshot && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {propKeys.map((key) => {
              const prop = snapshot.properties[key];
              if (!prop) return null;
              return (
                <div
                  key={key}
                  data-testid={`soil-prop-${key}`}
                  className="soily-card-subtle flex items-center justify-between gap-2 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-stone-600">
                      {dict.snapshot.properties[key]}
                    </p>
                    <p className="text-base font-extrabold text-stone-950 tabular-nums">
                      {prop.value}{" "}
                      <span className="text-xs font-semibold text-stone-500">{prop.unit}</span>
                      {typeof prop.uncertainty === "number" && (
                        <span className="ml-1 text-[11px] font-normal text-stone-400">
                          (±{prop.uncertainty})
                        </span>
                      )}
                    </p>
                  </div>
                  <ConfidenceBadge confidence={prop.confidence} />
                </div>
              );
            })}
          </div>
        )}

        {/* Photo cues (indicative only, no nutrient numbers) */}
        <div
          data-testid="photo-cues-card"
          className="rounded-2xl border border-amber-200 bg-amber-50/60 p-3.5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-extrabold text-stone-900">
              <Eye className="h-4 w-4 text-amber-700" />
              <span>{dict.snapshot.cuesTitle}</span>
            </h3>
            <div className="flex items-center gap-1.5">
              <span className="rounded-full bg-amber-200/80 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-950">
                Indicative
              </span>
              <span data-testid="photo-cues-confidence">
                <ConfidenceBadge confidence={cues.confidence} />
              </span>
            </div>
          </div>
          <p className="text-[11px] font-semibold text-amber-900">
            {dict.snapshot.indicativeBadge}
          </p>

          {soilPhoto && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/api/media/${soilPhoto.storage_path}`}
              alt="Soil surface"
              className="h-36 w-full rounded-xl object-cover border border-amber-200 shadow-2xs"
            />
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-stone-700">
                {dict.snapshot.cueColour}
              </label>
              <select
                value={cues.colour}
                onChange={(e) => setCues((c) => ({ ...c, colour: e.target.value }))}
                data-testid="cue-colour-select"
                className="soily-input w-full min-h-[42px] bg-white px-2.5 text-sm font-medium"
              >
                {withCurrentOption(COLOUR_OPTIONS, cues.colour).map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-stone-700">
                {dict.snapshot.cueSurface}
              </label>
              <select
                value={cues.surface_condition}
                onChange={(e) => setCues((c) => ({ ...c, surface_condition: e.target.value }))}
                data-testid="cue-surface-select"
                className="soily-input w-full min-h-[42px] bg-white px-2.5 text-sm font-medium"
              >
                {withCurrentOption(SURFACE_OPTIONS, cues.surface_condition).map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-stone-700">
                {dict.snapshot.cueErosion}
              </label>
              <select
                value={cues.erosion_signs}
                onChange={(e) => setCues((c) => ({ ...c, erosion_signs: e.target.value }))}
                data-testid="cue-erosion-select"
                className="soily-input w-full min-h-[42px] bg-white px-2.5 text-sm font-medium"
              >
                {withCurrentOption(EROSION_OPTIONS, cues.erosion_signs).map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-stone-700">
                {dict.snapshot.cueConfidence}
              </label>
              <select
                value={cues.confidence}
                onChange={(e) =>
                  setCues((c) => ({ ...c, confidence: e.target.value as Confidence }))
                }
                data-testid="cue-confidence-select"
                className="soily-input w-full min-h-[42px] bg-white px-2.5 text-sm font-medium"
              >
                {(["low", "medium", "high"] as Confidence[]).map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {dict.snapshot.confidence[lvl]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSaveCues}
            disabled={savingCues}
            data-testid="save-cues-btn"
            className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-stone-900 px-3 text-xs font-extrabold text-white transition hover:bg-stone-800"
          >
            {cuesSaved && <Check className="h-4 w-4 text-lime-300" />}
            <span>{savingCues ? dict.app.loading : dict.snapshot.saveCues}</span>
          </button>
        </div>
      </section>

      {/* M4: Season Plan */}
      <section
        id="section-plan"
        data-testid="season-plan-card"
        className="soily-card overflow-hidden"
      >
        {plan && <DemoGuidanceBanner validated={plan.validated} />}

        <div className="p-4 space-y-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-emerald-100 text-[#123826]">
                  <Sparkles className="h-4 w-4" />
                </span>
                <h2 className="text-base font-extrabold tracking-tight text-stone-900">
                  {dict.plan.title}
                </h2>
              </div>
              {plan && (
                <p
                  data-testid="plan-rules-source"
                  className="mt-1 text-[11px] font-medium text-stone-500"
                >
                  {dict.snapshot.sourceLabel}: {plan.source_system || "SAMPLE"} ({plan.rules_version})
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              {plan && <ListenButton text={planSpeechText} />}
              <button
                type="button"
                onClick={() => void generatePlan(season)}
                disabled={generatingPlan}
                data-testid="update-plan-btn"
                className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#d6d0c2] bg-[#faf8f3] px-3 text-xs font-bold text-stone-800 transition hover:bg-stone-100"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${generatingPlan ? "animate-spin" : ""}`} />
                <span>{dict.plan.generate}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#f2efe5] p-1">
            {(["Meher", "Belg"] as Season[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setSeason(s);
                  void generatePlan(s);
                }}
                disabled={generatingPlan}
                data-testid={`season-btn-${s}`}
                className={`min-h-[40px] rounded-lg text-xs font-extrabold transition ${
                  season === s
                    ? "bg-[#1a5338] text-white shadow-xs"
                    : "text-stone-700 hover:bg-white/60"
                }`}
              >
                {s === "Meher" ? dict.plan.seasonMeher : dict.plan.seasonBelg}
              </button>
            ))}
          </div>

          {plan && (
            <div className="space-y-3">
              {plan.history_summary?.last_season_outcome && (
                <div
                  data-testid="plan-last-season-summary"
                  className="soily-card-subtle p-3 text-xs space-y-1"
                >
                  <p className="font-extrabold text-stone-900">{dict.learning.lastSeasonTitle}</p>
                  <p className="text-stone-700 leading-relaxed">
                    {plan.history_summary.last_season_outcome.summary}
                  </p>
                </div>
              )}

              {(plan.yield_estimate || plan.profit_estimate) && (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {plan.yield_estimate && (
                    <div
                      data-testid="plan-yield-estimate"
                      className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 font-extrabold text-[#123826]">
                          <TrendingUp className="h-3.5 w-3.5 text-emerald-700" />
                          <span>{dict.learning.yieldEstimateTitle}</span>
                        </span>
                        <ConfidenceBadge confidence={plan.yield_estimate.confidence} />
                      </div>
                      <p className="text-base font-extrabold text-stone-950 tabular-nums">
                        {plan.yield_estimate.yield_range_q[0]}–{plan.yield_estimate.yield_range_q[1]} q
                        <span className="ml-1.5 text-[11px] font-semibold text-stone-600">
                          ({plan.yield_estimate.yield_range_q_per_ha[0]}–
                          {plan.yield_estimate.yield_range_q_per_ha[1]} q/ha)
                        </span>
                      </p>
                      <p className="text-[10px] font-mono text-stone-500">
                        {dict.learning.modelVersion}: {plan.yield_estimate.model_version} ·{" "}
                        {plan.yield_estimate.estimated_at.slice(0, 10)}
                      </p>
                      {plan.yield_estimate.reasons.length > 0 && (
                        <ul className="list-disc pl-4 text-[11px] text-stone-700 space-y-0.5">
                          {plan.yield_estimate.reasons.slice(0, 3).map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ul>
                      )}
                      {plan.yield_estimate.gate_reason && (
                        <p className="text-[10px] font-medium text-amber-900">
                          {plan.yield_estimate.gate_reason}
                        </p>
                      )}
                      <Link
                        href="/learning"
                        className="inline-block text-[11px] font-extrabold text-[#1a5338] underline"
                      >
                        {dict.learning.evalTitle} / {dict.learning.switchBaselineBtn}
                      </Link>
                    </div>
                  )}

                  {plan.profit_estimate && (
                    <div
                      data-testid="plan-profit-estimate"
                      className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3.5 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 font-extrabold text-stone-900">
                          <Coins className="h-3.5 w-3.5 text-amber-700" />
                          <span>{dict.learning.profitEstimateTitle}</span>
                        </span>
                        <ConfidenceBadge confidence={plan.profit_estimate.confidence} />
                      </div>
                      {plan.profit_estimate.profit_range_etb ? (
                        <>
                          <p className="text-base font-extrabold text-stone-950 tabular-nums">
                            {plan.profit_estimate.profit_range_etb[0]}–
                            {plan.profit_estimate.profit_range_etb[1]} ETB
                          </p>
                          <p className="text-[11px] text-stone-600 leading-relaxed">
                            {plan.profit_estimate.note}
                          </p>
                        </>
                      ) : (
                        <p className="text-[11px] font-semibold text-amber-900">
                          {dict.learning.profitMissing}
                        </p>
                      )}
                      <p className="text-[10px] font-mono text-stone-500">
                        {plan.profit_estimate.model_version} ·{" "}
                        {plan.profit_estimate.estimated_at.slice(0, 10)}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {plan.ranked_options.map((opt, idx) => (
                <div key={opt.crop} className="space-y-2">
                  {idx === 1 && (
                    <p className="pt-1 text-[11px] font-extrabold uppercase tracking-wider text-stone-500">
                      {dict.plan.otherOptions}
                    </p>
                  )}
                  <div
                    data-testid={`crop-option-${opt.crop}`}
                    className={`rounded-2xl border p-3.5 space-y-2.5 ${
                      idx === 0
                        ? "border-emerald-400 bg-gradient-to-b from-emerald-50/90 to-white shadow-xs"
                        : "border-[#e5dfd0] bg-[#faf8f3]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`flex h-7 w-7 items-center justify-center rounded-xl text-xs font-extrabold ${
                            idx === 0
                              ? "bg-[#123826] text-lime-300"
                              : "bg-stone-200 text-stone-700"
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span className="text-base font-extrabold text-stone-900">
                          {opt.display_name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {idx === 0 && (
                          <span className="rounded-full bg-[#1a5338] px-2.5 py-0.5 text-[10px] font-extrabold text-lime-200">
                            {dict.plan.topPick}
                          </span>
                        )}
                        <span className="rounded-full bg-stone-200/80 px-2.5 py-0.5 text-[10px] font-bold text-stone-700">
                          {opt.status}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {opt.recommendations.map((rec) => (
                        <div
                          key={rec.rule_id}
                          className="rounded-xl bg-white p-3 border border-[#e5dfd0] text-xs space-y-2"
                        >
                          <p className="font-bold text-stone-900 leading-snug">{rec.text}</p>
                          {rec.fertilizer_package && rec.fertilizer_package.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {rec.fertilizer_package.map((f, fIdx) => (
                                <span
                                  key={`${rec.rule_id}-f-${fIdx}`}
                                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-950 tabular-nums"
                                >
                                  {f.product}: {f.rate_kg_per_ha} kg/ha ({f.plot_total_kg} kg plot) ·{" "}
                                  {f.timing}
                                </span>
                              ))}
                            </div>
                          )}
                          <p className="text-stone-600 leading-relaxed">
                            <span className="font-extrabold text-stone-800">
                              {dict.plan.whyLabel}:
                            </span>{" "}
                            {rec.reason}
                          </p>
                          {rec.previous_outcome && (
                            <p
                              data-testid={`tried-before-${rec.rule_id}`}
                              className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] font-semibold text-amber-950"
                            >
                              {dict.learning.triedBeforeBadge}: {rec.previous_outcome.summary}
                            </p>
                          )}
                          <p className="text-[10px] font-mono text-stone-400">
                            {dict.plan.ruleId}: {rec.rule_id}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <AdviceFeedbackCard plotId={id} screen="plan" planId={plan?.id ?? null} />

      <div id="section-watch">
        <WatchSection
          plotId={id}
          season={season}
          defaultCrop={plan?.crop || plot.last_crop || "tef"}
          initialThisWeek={thisWeek}
          initialActivities={activities}
          initialIndicators={indicators}
          initialEvents={events}
          initialMutedTypes={plot.muted_alert_types || []}
        />
      </div>

      <div id="section-calibration" className="space-y-4">
        <SoilCalibrationCard
          plotId={id}
          initialCalibrations={calibrations}
          initialPredictions={predictions}
        />

        <ChannelLinkCard plotId={id} initialLinks={channelLinks} />
      </div>
    </div>
  );
}
