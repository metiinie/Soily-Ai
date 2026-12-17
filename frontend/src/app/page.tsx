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

  const handleSync = async () => {
    await syncNow();
    setDrafts(listOfflineDrafts());
    await loadPlots();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-extrabold text-stone-900">{greeting}</h1>
        <span className="rounded-full bg-stone-200 px-2.5 py-1 text-xs font-bold text-stone-700">
          {filteredPlots.length}
        </span>
      </div>

      <Link
        href="/plots/new"
        data-testid="register-plot-cta"
        className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-800 px-4 py-3.5 text-base font-extrabold text-white shadow-md active:scale-[0.99]"
      >
        <Plus className="h-6 w-6" />
        <span>{dict.home.registerPlot}</span>
      </Link>

      {/* Pending Offline Drafts */}
      {drafts.length > 0 && (
        <section
          data-testid="pending-drafts-card"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-xs font-extrabold text-amber-950">
              <CloudUpload className="h-4 w-4 text-amber-800" />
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
                className="flex min-h-[36px] items-center gap-1 rounded-lg bg-amber-900 px-2.5 text-xs font-bold text-white"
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
        <div className="space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-stone-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={dict.home.searchPlaceholder}
              data-testid="plot-search-input"
              className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white pl-9 pr-3 text-sm"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setNeedsVisitOnly(false)}
              data-testid="filter-all"
              className={`min-h-[38px] rounded-full border px-3 text-xs font-bold ${
                !needsVisitOnly
                  ? "border-emerald-800 bg-emerald-800 text-white"
                  : "border-stone-300 bg-white text-stone-700"
              }`}
            >
              {dict.home.filterAll}
            </button>
            <button
              type="button"
              onClick={() => setNeedsVisitOnly(true)}
              data-testid="filter-needs-visit"
              className={`min-h-[38px] rounded-full border px-3 text-xs font-bold ${
                needsVisitOnly
                  ? "border-rose-700 bg-rose-700 text-white"
                  : "border-stone-300 bg-white text-stone-700"
              }`}
            >
              {dict.home.filterNeedsVisit}
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-stone-200 bg-white p-6 text-center text-sm text-stone-500">
          {dict.app.loading}
        </div>
      ) : filteredPlots.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-center space-y-2">
          <p className="font-bold text-stone-800">{dict.home.emptyTitle}</p>
          <p className="text-sm text-stone-600">{dict.home.emptyBody}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredPlots.map((plot) => (
            <div
              key={plot.id}
              data-testid={`plot-card-${plot.id}`}
              className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h2 className="text-base font-extrabold text-stone-900">{plot.name}</h2>
                    {plot.needs_visit && (
                      <span
                        data-testid={`needs-visit-badge-${plot.id}`}
                        className="inline-flex items-center gap-1 rounded-full bg-rose-100 border border-rose-300 px-2 py-0.5 text-[10px] font-extrabold text-rose-900"
                      >
                        <AlertCircle className="h-3 w-3" />
                        <span>{dict.home.needsVisitBadge}</span>
                      </span>
                    )}
                  </div>
                  <p className="flex items-center gap-1 text-xs text-stone-600 mt-0.5">
                    <MapPin className="h-3.5 w-3.5 text-emerald-700" />
                    <span>
                      {plot.farmer_name || ""}
                      {plot.village_or_woreda ? ` · ${plot.village_or_woreda}` : ""}
                    </span>
                  </p>
                </div>
                <span className="shrink-0 rounded-xl bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-xs font-extrabold text-emerald-900">
                  {plot.area_ha} {dict.home.areaUnit}
                </span>
              </div>

              {plot.last_crop && (
                <p className="text-xs text-stone-600">
                  <span className="font-semibold">{dict.home.lastCropLabel}:</span>{" "}
                  {plot.last_crop}
                </p>
              )}

              <div className="grid grid-cols-3 gap-2 pt-1">
                <Link
                  href={`/plots/${plot.id}`}
                  className="col-span-1 flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-emerald-700 px-2 text-xs font-bold text-white"
                >
                  <span>{dict.home.openPlot}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link
                  href={`/plots/${plot.id}/explain`}
                  className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-stone-300 bg-stone-50 px-2 text-xs font-bold text-stone-800"
                >
                  <MessageCircleQuestion className="h-3.5 w-3.5 text-emerald-700" />
                  <span>{dict.home.explainShort}</span>
                </Link>
                <Link
                  href={`/plots/${plot.id}/harvest`}
                  className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-stone-300 bg-stone-50 px-2 text-xs font-bold text-stone-800"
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
