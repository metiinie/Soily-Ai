"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  Plus,
  MapPin,
  MessageCircleQuestion,
  Wheat,
  ArrowRight,
  Search,
  AlertCircle,
  CloudUpload,
  RefreshCw,
  Sprout,
  Layers,
} from "lucide-react";
import { useApp } from "@/components/AppContext";
import { listOfflineDrafts, type OfflineDraft } from "@/lib/offline-sync";
import type { Plot } from "@/lib/types";

export default function HomePage() {
  const { dict, user, isOnline, syncingDrafts, syncNow } = useApp();
  const router = useRouter();
  const [plots, setPlots] = useState<Plot[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [needsVisitOnly, setNeedsVisitOnly] = useState(false);
  const [drafts, setDrafts] = useState<OfflineDraft[]>([]);

  const loadPlots = useCallback(async () => {
    try {
      const res = await fetch("/api/plots", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (res.status === 403) {
        router.replace("/partner");
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as { plots: Plot[] };
        setPlots(data.plots || []);
      }
    } catch {
      // Offline fallback: keep current list
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    setDrafts(listOfflineDrafts());
    void loadPlots();

    const onDraftsChanged = () => {
      setDrafts(listOfflineDrafts());
      if (navigator.onLine) void loadPlots();
    };
    window.addEventListener("soily-drafts-changed", onDraftsChanged);
    return () => window.removeEventListener("soily-drafts-changed", onDraftsChanged);
  }, [loadPlots]);

  const greeting =
    user?.role === "agent" ? dict.home.greetingAgent : dict.home.greetingFarmer;

  const qLower = query.trim().toLowerCase();
  const filteredPlots = plots.filter((p) => {
    if (needsVisitOnly && !p.needs_visit) return false;
    if (!qLower) return true;
    return (
      p.name.toLowerCase().includes(qLower) ||
      (p.farmer_name || "").toLowerCase().includes(qLower) ||
      (p.village_or_woreda || "").toLowerCase().includes(qLower) ||
      (p.last_crop || "").toLowerCase().includes(qLower)
    );
  });

  const totalAreaHa =
    Math.round(plots.reduce((acc, p) => acc + Number(p.area_ha || 0), 0) * 100) / 100;
  const needsVisitCount = plots.filter((p) => p.needs_visit).length;

  const handleSync = async () => {
    await syncNow();
    setDrafts(listOfflineDrafts());
    await loadPlots();
  };

  return (
    <div className="space-y-4">
      {/* Overview Header Card */}
      <div className="soily-card overflow-hidden">
        <div className="bg-gradient-to-br from-[#123826] via-[#1a5338] to-[#236946] px-4 py-4 text-white">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-lime-200/90">
                {user?.email || dict.app.name}
              </p>
              <h1 className="mt-0.5 text-xl font-extrabold tracking-tight">{greeting}</h1>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-xs font-extrabold text-white ring-1 ring-white/20 tabular-nums">
              <Layers className="h-3.5 w-3.5 text-lime-300" />
              <span>{filteredPlots.length}</span>
            </span>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-black/20 px-2 py-2 ring-1 ring-white/10">
              <p className="text-[10px] font-medium text-emerald-100/80">Plots</p>
              <p className="text-sm font-extrabold tabular-nums">{plots.length}</p>
            </div>
            <div className="rounded-xl bg-black/20 px-2 py-2 ring-1 ring-white/10">
              <p className="text-[10px] font-medium text-emerald-100/80">Total Area</p>
              <p className="text-sm font-extrabold tabular-nums">
                {totalAreaHa} {dict.home.areaUnit}
              </p>
            </div>
            <div className="rounded-xl bg-black/20 px-2 py-2 ring-1 ring-white/10">
              <p className="text-[10px] font-medium text-emerald-100/80">
                {dict.home.needsVisitBadge}
              </p>
              <p
                className={`text-sm font-extrabold tabular-nums ${
                  needsVisitCount > 0 ? "text-amber-300" : "text-lime-300"
                }`}
              >
                {needsVisitCount}
              </p>
            </div>
          </div>
        </div>

        <div className="p-3 bg-white">
          <Link
            href="/plots/new"
            data-testid="register-plot-cta"
            className="flex min-h-[52px] w-full items-center justify-between rounded-2xl bg-gradient-to-r from-[#1a5338] to-[#236b48] px-4 py-3 text-sm font-extrabold text-white shadow-sm transition hover:brightness-105 active:scale-[0.99]"
          >
            <span className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-lime-300 text-[#123826]">
                <Plus className="h-4.5 w-4.5" strokeWidth={2.75} />
              </span>
              <span>{dict.home.registerPlot}</span>
            </span>
            <ArrowRight className="h-4.5 w-4.5 text-lime-200" />
          </Link>
        </div>
      </div>

      {/* Pending Offline Drafts */}
      {drafts.length > 0 && (
        <section
          data-testid="pending-drafts-card"
          className="rounded-2xl border border-amber-300 bg-amber-50/95 p-3.5 shadow-xs space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-xs font-extrabold text-amber-950">
              <CloudUpload className="h-4 w-4 text-amber-700" />
              <span>
                {dict.home.pendingDraftsTitle} ({drafts.length})
              </span>
            </h2>
            {isOnline && (
              <button
                type="button"
                onClick={() => void handleSync()}
                disabled={syncingDrafts}
                data-testid="home-sync-now-btn"
                className="flex min-h-[34px] items-center gap-1 rounded-xl bg-amber-900 px-3 text-xs font-bold text-white transition hover:bg-amber-950"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingDrafts ? "animate-spin" : ""}`} />
                <span>{syncingDrafts ? dict.app.syncing : dict.app.syncNow}</span>
              </button>
            )}
          </div>
          <div className="space-y-1.5">
            {drafts.map((d) => (
              <div
                key={d.id}
                className="rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs"
              >
                <p className="font-bold text-stone-900">
                  {d.kind === "register_plot"
                    ? `${d.payload.name} (${d.payload.area_ha} ${dict.home.areaUnit})`
                    : `${dict.home.harvestShort}: ${d.payload.crop} (${d.payload.yield_quintal} q)`}
                </p>
                {d.last_error && <p className="text-[11px] text-rose-700">{d.last_error}</p>}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Search & Needs Visit Filter */}
      {plots.length > 0 && (
        <div className="space-y-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-stone-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={dict.home.searchPlaceholder}
              data-testid="plot-search-input"
              className="soily-input w-full min-h-[44px] bg-white pl-10 pr-3.5 text-sm shadow-2xs"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setNeedsVisitOnly(false)}
              data-testid="filter-all"
              className={`min-h-[36px] rounded-full border px-3.5 text-xs font-extrabold transition ${
                !needsVisitOnly
                  ? "border-[#123826] bg-[#123826] text-white shadow-xs"
                  : "border-[#e5dfd0] bg-white text-stone-700 hover:bg-stone-50"
              }`}
            >
              {dict.home.filterAll} ({plots.length})
            </button>
            <button
              type="button"
              onClick={() => setNeedsVisitOnly(true)}
              data-testid="filter-needs-visit"
              className={`min-h-[36px] rounded-full border px-3.5 text-xs font-extrabold transition ${
                needsVisitOnly
                  ? "border-rose-700 bg-rose-700 text-white shadow-xs"
                  : "border-[#e5dfd0] bg-white text-stone-700 hover:bg-stone-50"
              }`}
            >
              {dict.home.filterNeedsVisit}
              {needsVisitCount > 0 ? ` (${needsVisitCount})` : ""}
            </button>
          </div>
        </div>
      )}

      {/* Plot List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="soily-card p-4 space-y-3 animate-pulse">
              <div className="h-5 w-1/2 rounded-lg bg-stone-200" />
              <div className="h-3.5 w-2/3 rounded-lg bg-stone-100" />
              <div className="grid grid-cols-3 gap-2 pt-1">
                <div className="h-10 rounded-xl bg-stone-200" />
                <div className="h-10 rounded-xl bg-stone-100" />
                <div className="h-10 rounded-xl bg-stone-100" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredPlots.length === 0 ? (
        <div className="soily-card border-dashed p-8 text-center space-y-2.5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
            <Sprout className="h-6 w-6" />
          </div>
          <p className="text-base font-extrabold text-stone-900">{dict.home.emptyTitle}</p>
          <p className="text-xs leading-relaxed text-stone-600">{dict.home.emptyBody}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredPlots.map((plot) => (
            <div
              key={plot.id}
              data-testid={`plot-card-${plot.id}`}
              className={`soily-card border-l-4 p-4 space-y-3 transition hover:shadow-md ${
                plot.needs_visit ? "border-l-rose-600" : "border-l-[#1a5338]"
              }`}
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h2 className="text-[15px] font-extrabold tracking-tight text-stone-900">
                      {plot.name}
                    </h2>
                    {plot.needs_visit && (
                      <span
                        data-testid={`needs-visit-badge-${plot.id}`}
                        className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-extrabold text-rose-800"
                      >
                        <AlertCircle className="h-3 w-3" />
                        <span>{dict.home.needsVisitBadge}</span>
                      </span>
                    )}
                  </div>
                  <p className="flex items-center gap-1.5 text-xs font-medium text-stone-600">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                    <span className="truncate">
                      {plot.farmer_name || ""}
                      {plot.village_or_woreda ? ` · ${plot.village_or_woreda}` : ""}
                    </span>
                  </p>
                </div>

                <span className="shrink-0 rounded-xl border border-emerald-200 bg-emerald-50/90 px-2.5 py-1 text-xs font-extrabold text-[#123826] tabular-nums">
                  {plot.area_ha} {dict.home.areaUnit}
                </span>
              </div>

              {plot.last_crop && (
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#f6f4ec] px-2.5 py-1 text-[11px] font-semibold text-stone-700">
                    <Sprout className="h-3 w-3 text-emerald-700" />
                    <span>
                      {dict.home.lastCropLabel}:{" "}
                      <strong className="text-stone-900">{plot.last_crop}</strong>
                    </span>
                  </span>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 pt-0.5">
                <Link
                  href={`/plots/${plot.id}`}
                  className="flex min-h-[42px] items-center justify-center gap-1 rounded-xl bg-[#1a5338] px-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#123826] active:scale-[0.98]"
                >
                  <span>{dict.home.openPlot}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-lime-300" />
                </Link>
                <Link
                  href={`/plots/${plot.id}/explain`}
                  className="flex min-h-[42px] items-center justify-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50/70 px-2 text-xs font-bold text-emerald-950 transition hover:bg-emerald-100/80 active:scale-[0.98]"
                >
                  <MessageCircleQuestion className="h-3.5 w-3.5 text-emerald-700" />
                  <span>{dict.home.explainShort}</span>
                </Link>
                <Link
                  href={`/plots/${plot.id}/harvest`}
                  className="flex min-h-[42px] items-center justify-center gap-1 rounded-xl border border-amber-200 bg-amber-50/80 px-2 text-xs font-bold text-amber-950 transition hover:bg-amber-100/80 active:scale-[0.98]"
                >
                  <Wheat className="h-3.5 w-3.5 text-amber-700" />
                  <span>{dict.home.harvestShort}</span>
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
