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
} from "lucide-react";
import { useApp } from "@/components/AppContext";
import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { DemoGuidanceBanner } from "@/components/DemoGuidanceBanner";
import { ListenButton } from "@/components/ListenButton";
import type { PhotoCues, Plot, PlotMedia, Season, SeasonPlan, SoilSnapshot } from "@/lib/types";

const COLOUR_OPTIONS = ["Dark brown", "Reddish brown", "Dark grey / black", "Light brown / sandy"];
const SURFACE_OPTIONS = ["Crumbly / tilled", "Slightly crusted", "Cloddy / cracking", "Hard / compacted"];
const EROSION_OPTIONS = ["None visible", "Mild sheet wash", "Rills or gullies", "Surface cracks when dry"];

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
          const data = (await res.json()) as { plan: SeasonPlan };
          setPlan(data.plan);
        }
      } finally {
        setGeneratingPlan(false);
      }
    },
    [id, language]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/plots/${id}`, { cache: "no-store" });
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
        };
        if (!active) return;
        setPlot(data.plot);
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
  }, [id, router, fetchSnapshot, generatePlan]);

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
      }
    } finally {
      setSavingCues(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl bg-white p-6 text-center text-sm text-stone-500">
        {dict.app.loading}
      </div>
    );
  }

  if (!plot) {
    return <div className="rounded-2xl bg-white p-6 text-center text-sm">Plot not found.</div>;
  }

  const soilPhoto = media.find((m) => m.kind === "soil_photo" && m.storage_path);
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

  const planSpeechText = plan
    ? `${plan.season} ${plan.year}. Best match: ${plan.crop}. ${plan.recommendations[0]?.text ?? ""} ${plan.recommendations[0]?.reason ?? ""}`
    : "";

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link
            href="/"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-stone-300 bg-white"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="text-lg font-extrabold text-stone-900">{plot.name}</h1>
            <p className="text-xs text-stone-600">
              {plot.farmer_name} · {plot.area_ha} {dict.home.areaUnit}
            </p>
          </div>
        </div>
      </div>

      {/* Quick Action Bar */}
      <div className="grid grid-cols-2 gap-2">
        <Link
          href={`/plots/${id}/explain`}
          data-testid="goto-explain-btn"
          className="flex min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-emerald-800 px-3 text-sm font-extrabold text-white shadow-sm"
        >
          <MessageCircleQuestion className="h-5 w-5" />
          <span>{dict.plan.askWhyBtn}</span>
        </Link>
        <Link
          href={`/plots/${id}/harvest`}
          data-testid="goto-harvest-btn"
          className="flex min-h-[52px] items-center justify-center gap-2 rounded-2xl border-2 border-amber-600 bg-amber-50 px-3 text-sm font-extrabold text-amber-950"
        >
          <Wheat className="h-5 w-5 text-amber-700" />
          <span>{dict.plan.recordHarvestBtn}</span>
        </Link>
      </div>

      {/* M3: Soil Snapshot */}
      <section
        data-testid="soil-snapshot-card"
        className="rounded-2xl border border-stone-200 bg-white p-4 space-y-3 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-stone-900">{dict.snapshot.title}</h2>
            <p className="text-xs text-stone-500">
              {dict.snapshot.depthLabel}
              {snapshot ? ` · ${dict.snapshot.sourceLabel}: ${snapshot.source}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {snapshot && <ListenButton text={snapshotSpeechText} />}
            <button
              type="button"
              onClick={() => fetchSnapshot(true)}
              disabled={fetchingSnapshot}
              className="flex min-h-[44px] items-center gap-1 rounded-xl border border-stone-300 bg-stone-50 px-3 text-xs font-bold text-stone-800"
            >
              <RefreshCw className={`h-4 w-4 ${fetchingSnapshot ? "animate-spin" : ""}`} />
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
          <div className="grid grid-cols-1 gap-2">
            {propKeys.map((key) => {
              const prop = snapshot.properties[key];
              if (!prop) return null;
              return (
                <div
                  key={key}
                  data-testid={`soil-prop-${key}`}
                  className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5"
                >
                  <div>
                    <p className="text-xs font-bold text-stone-700">
                      {dict.snapshot.properties[key]}
                    </p>
                    <p className="text-base font-extrabold text-stone-950">
                      {prop.value}{" "}
                      <span className="text-xs font-medium text-stone-600">{prop.unit}</span>
                    </p>
                  </div>
                  <ConfidenceBadge confidence={prop.confidence} />
                </div>
              );
            })}
          </div>
        )}

        {/* Photo cues (indicative only, no nutrient numbers) */}
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-extrabold text-stone-900">
              <Eye className="h-4 w-4 text-amber-700" />
              <span>{dict.snapshot.cuesTitle}</span>
            </h3>
            <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-950">
              Indicative
            </span>
          </div>
          <p className="text-[11px] font-semibold text-amber-900">
            {dict.snapshot.indicativeBadge}
          </p>

          {soilPhoto && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/api/media/${soilPhoto.storage_path}`}
              alt="Soil surface"
              className="h-32 w-full rounded-xl object-cover border border-stone-200"
            />
          )}

          <div className="grid grid-cols-1 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-stone-700">
                {dict.snapshot.cueColour}
              </label>
              <select
                value={cues.colour}
                onChange={(e) => setCues((c) => ({ ...c, colour: e.target.value }))}
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-2.5 text-sm"
              >
                {COLOUR_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-stone-700">
                {dict.snapshot.cueSurface}
              </label>
              <select
                value={cues.surface_condition}
                onChange={(e) => setCues((c) => ({ ...c, surface_condition: e.target.value }))}
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-2.5 text-sm"
              >
                {SURFACE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-stone-700">
                {dict.snapshot.cueErosion}
              </label>
              <select
                value={cues.erosion_signs}
                onChange={(e) => setCues((c) => ({ ...c, erosion_signs: e.target.value }))}
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-2.5 text-sm"
              >
                {EROSION_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSaveCues}
            disabled={savingCues}
            className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-stone-800 px-3 text-xs font-bold text-white"
          >
            {cuesSaved && <Check className="h-4 w-4 text-lime-300" />}
            <span>{savingCues ? dict.app.loading : dict.snapshot.saveCues}</span>
          </button>
        </div>
      </section>

      {/* M4: Season Plan */}
      <section
        data-testid="season-plan-card"
        className="rounded-2xl border border-stone-200 bg-white overflow-hidden shadow-xs"
      >
        {plan && <DemoGuidanceBanner validated={plan.validated} />}

        <div className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-stone-900">{dict.plan.title}</h2>
            {plan && <ListenButton text={planSpeechText} />}
          </div>

          <div className="flex gap-2">
            {(["Meher", "Belg"] as Season[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setSeason(s);
                  void generatePlan(s);
                }}
                disabled={generatingPlan}
                className={`min-h-[44px] flex-1 rounded-xl border text-xs font-bold ${
                  season === s
                    ? "border-emerald-700 bg-emerald-700 text-white"
                    : "border-stone-300 bg-stone-50 text-stone-800"
                }`}
              >
                {s === "Meher" ? dict.plan.seasonMeher : dict.plan.seasonBelg}
              </button>
            ))}
          </div>

          {plan && (
            <div className="space-y-3">
              {plan.ranked_options.map((opt, idx) => (
                <div
                  key={opt.crop}
                  data-testid={`crop-option-${opt.crop}`}
                  className={`rounded-xl border p-3 space-y-2 ${
                    idx === 0
                      ? "border-emerald-500 bg-emerald-50/70"
                      : "border-stone-200 bg-stone-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-800 text-xs font-extrabold text-white">
                        {idx + 1}
                      </span>
                      <span className="text-base font-extrabold text-stone-900">
                        {opt.display_name}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {idx === 0 && (
                        <span className="rounded-full bg-emerald-700 px-2.5 py-0.5 text-[10px] font-bold text-white">
                          {dict.plan.topPick}
                        </span>
                      )}
                      <span className="rounded-full bg-stone-200 px-2 py-0.5 text-[10px] font-bold text-stone-700">
                        {opt.status}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {opt.recommendations.map((rec) => (
                      <div
                        key={rec.rule_id}
                        className="rounded-lg bg-white p-2.5 border border-stone-200 text-xs space-y-1"
                      >
                        <p className="font-semibold text-stone-900">{rec.text}</p>
                        <p className="text-stone-600">
                          <span className="font-bold">{dict.plan.whyLabel}:</span> {rec.reason}
                        </p>
                        <p className="text-[10px] font-mono text-stone-500">
                          {dict.plan.ruleId}: {rec.rule_id}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
