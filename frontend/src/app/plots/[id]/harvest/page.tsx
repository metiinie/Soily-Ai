"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, BarChart3, CheckCircle2, CloudOff, History, Wheat } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { SeasonComparisonCard } from "@/components/SeasonComparisonCard";
import { VoiceOrTextInput } from "@/components/VoiceOrTextInput";
import {
  enqueueHarvestDraft,
  isLikelyNetworkError,
  listOfflineDrafts,
  type OfflineDraft,
} from "@/lib/offline-sync";
import type {
  HarvestRecord,
  Plot,
  PlotHarvestSummary,
  Season,
  SeasonPlan,
  SeasonProductionRow,
} from "@/lib/types";

export default function HarvestPage() {
  const { id } = useParams<{ id: string }>();
  const { dict } = useApp();
  const router = useRouter();

  const [plot, setPlot] = useState<Plot | null>(null);
  const [plan, setPlan] = useState<SeasonPlan | null>(null);
  const [harvests, setHarvests] = useState<HarvestRecord[]>([]);
  const [harvestSummary, setHarvestSummary] = useState<PlotHarvestSummary | null>(null);
  const [seasonComparison, setSeasonComparison] = useState<SeasonProductionRow[]>([]);

  const [yieldQ, setYieldQ] = useState("");
  const [totalCost, setTotalCost] = useState("");
  const [pricePerQ, setPricePerQ] = useState("");
  const [crop, setCrop] = useState("tef");
  const [season, setSeason] = useState<Season>("Meher");
  const [estYieldQ, setEstYieldQ] = useState("");

  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [savedOffline, setSavedOffline] = useState(false);
  const [pendingDrafts, setPendingDrafts] = useState<OfflineDraft[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadDrafts = () => {
      setPendingDrafts(
        listOfflineDrafts().filter(
          (d) => d.kind === "record_harvest" && d.payload.plot_id === id
        )
      );
    };
    loadDrafts();
    window.addEventListener("soily-drafts-changed", loadDrafts);
    return () => window.removeEventListener("soily-drafts-changed", loadDrafts);
  }, [id]);

  useEffect(() => {
    fetch(`/api/plots/${id}`, { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as {
            plot: Plot;
            plan: SeasonPlan | null;
            harvests: HarvestRecord[];
            harvest_summary?: PlotHarvestSummary;
            season_comparison?: SeasonProductionRow[];
          };
          setPlot(data.plot);
          setPlan(data.plan);
          setHarvests(data.harvests || []);
          setHarvestSummary(data.harvest_summary ?? null);
          setSeasonComparison(data.season_comparison || []);
          if (data.plan) {
            setCrop(data.plan.crop);
            setSeason(data.plan.season);
          }
        }
      })
      .catch(() => {});
  }, [id, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedBanner(false);

    const y = parseFloat(yieldQ);
    const c = parseFloat(totalCost);
    const p = parseFloat(pricePerQ);
    if (Number.isNaN(y) || Number.isNaN(c) || Number.isNaN(p)) {
      setError("Please enter valid numbers for yield, cost, and price.");
      return;
    }

    const est = estYieldQ.trim() ? parseFloat(estYieldQ) : null;
    const harvestBody = {
      season,
      year: new Date().getFullYear(),
      crop,
      yield_quintal: y,
      total_cost_etb: c,
      price_etb_per_quintal: p,
      estimated_yield_quintal: est !== null && !Number.isNaN(est) ? est : null,
    };

    setSaving(true);
    setSavedOffline(false);
    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        enqueueHarvestDraft({ plot_id: id, plot_name: plot?.name, ...harvestBody });
        setYieldQ("");
        setTotalCost("");
        setPricePerQ("");
        setEstYieldQ("");
        setSavedOffline(true);
        return;
      }

      const res = await fetch(`/api/plots/${id}/harvest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(harvestBody),
      });
      const data = (await res.json()) as {
        harvest?: HarvestRecord;
        harvest_summary?: PlotHarvestSummary;
        error?: string;
      };
      if (!res.ok || !data.harvest) {
        setError(data.error || "Could not save harvest");
        return;
      }

      setHarvests((prev) => [data.harvest!, ...prev]);
      if (data.harvest_summary) setHarvestSummary(data.harvest_summary);
      setYieldQ("");
      setTotalCost("");
      setPricePerQ("");
      setEstYieldQ("");
      setSavedBanner(true);
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        enqueueHarvestDraft({ plot_id: id, plot_name: plot?.name, ...harvestBody });
        setYieldQ("");
        setTotalCost("");
        setPricePerQ("");
        setEstYieldQ("");
        setSavedOffline(true);
      } else {
        setError("Network error saving harvest");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Link
          href={`/plots/${id}`}
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#e5dfd0] bg-white text-stone-700 shadow-2xs transition hover:bg-stone-50"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-lg font-extrabold tracking-tight text-stone-900">
            {dict.harvest.title}
          </h1>
          <p className="truncate text-xs font-semibold text-[#1a5338]">{plot?.name || ""}</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div className="soily-card grid grid-cols-2 gap-2.5 p-4">
          <div>
            <label className="mb-1.5 block text-xs font-bold text-stone-700">
              {dict.harvest.qCrop}
            </label>
            <input
              type="text"
              required
              value={crop}
              onChange={(e) => setCrop(e.target.value)}
              data-testid="harvest-crop-input"
              className="soily-input w-full min-h-[44px] px-3 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-bold text-stone-700">
              {dict.harvest.qSeason}
            </label>
            <select
              value={season}
              onChange={(e) => setSeason(e.target.value as Season)}
              className="soily-input w-full min-h-[44px] px-3 text-sm font-semibold"
            >
              <option value="Meher">{dict.plan.seasonMeher}</option>
              <option value="Belg">{dict.plan.seasonBelg}</option>
            </select>
          </div>
        </div>

        <VoiceOrTextInput
          label={dict.harvest.qYield}
          value={yieldQ}
          onChange={(v) => setYieldQ(v.replace(/[^\d.]/g, "") || v)}
          hintKey="harvest"
          inputType="number"
          placeholder="12"
          testId="harvest-yield-input"
        />

        <VoiceOrTextInput
          label={dict.harvest.qCost}
          value={totalCost}
          onChange={(v) => setTotalCost(v.replace(/[^\d.]/g, "") || v)}
          hintKey="harvest"
          inputType="number"
          placeholder="4500"
          testId="harvest-cost-input"
        />

        <VoiceOrTextInput
          label={dict.harvest.qPrice}
          value={pricePerQ}
          onChange={(v) => setPricePerQ(v.replace(/[^\d.]/g, "") || v)}
          hintKey="harvest"
          inputType="number"
          placeholder="5200"
          testId="harvest-price-input"
        />

        <div className="soily-card p-4">
          <label className="mb-1.5 block text-xs font-bold text-stone-700">
            {dict.harvest.qEstimate}
          </label>
          <input
            type="number"
            step="any"
            value={estYieldQ}
            onChange={(e) => setEstYieldQ(e.target.value)}
            placeholder="Optional"
            data-testid="harvest-est-input"
            className="soily-input w-full min-h-[44px] px-3 text-base font-bold tabular-nums"
          />
        </div>

        {error && (
          <p role="alert" className="rounded-xl bg-rose-100 p-3 text-xs font-bold text-rose-900">
            {error}
          </p>
        )}

        {savedBanner && (
          <p
            data-testid="harvest-saved-banner"
            className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-extrabold text-emerald-950"
          >
            <CheckCircle2 className="h-4.5 w-4.5 text-emerald-700" />
            <span>{dict.harvest.saved}</span>
          </p>
        )}

        {savedOffline && (
          <p
            data-testid="harvest-offline-saved"
            className="flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-bold text-amber-950"
          >
            <CloudOff className="h-4 w-4 shrink-0" />
            <span>{dict.app.savedOfflineBanner}</span>
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          data-testid="save-harvest-btn"
          className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#123826] to-[#1e6041] px-4 text-sm font-extrabold text-white shadow-md transition hover:brightness-105 active:scale-[0.99]"
        >
          <Wheat className="h-4.5 w-4.5 text-lime-300" />
          <span>{saving ? dict.app.loading : dict.harvest.saveHarvest}</span>
        </button>
      </form>

      {/* Plot Harvest Analytics */}
      {harvestSummary && harvestSummary.record_count > 0 && (
        <section
          data-testid="harvest-analytics-card"
          className="soily-card border-amber-200/80 bg-gradient-to-b from-amber-50/80 to-white p-4 space-y-3"
        >
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-amber-950">
            <BarChart3 className="h-4 w-4 text-amber-700" />
            <span>{dict.harvest.analyticsTitle}</span>
          </h2>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="rounded-xl border border-amber-200/80 bg-white p-2.5">
              <p className="text-[10px] font-bold text-stone-500">
                {dict.harvest.seasonsRecorded}
              </p>
              <p className="mt-0.5 text-sm font-extrabold text-stone-900 tabular-nums">
                {harvestSummary.record_count}
              </p>
            </div>
            <div className="rounded-xl border border-amber-200/80 bg-white p-2.5">
              <p className="text-[10px] font-bold text-stone-500">
                {dict.harvest.avgYieldPerHa}
              </p>
              <p className="mt-0.5 text-sm font-extrabold text-[#123826] tabular-nums">
                {harvestSummary.averages.avg_yield_q_per_ha ?? 0} q/ha
              </p>
            </div>
            <div className="rounded-xl border border-amber-200/80 bg-white p-2.5">
              <p className="text-[10px] font-bold text-stone-500">{dict.harvest.totalNet}</p>
              <p className="mt-0.5 text-sm font-extrabold text-stone-900 tabular-nums">
                {harvestSummary.totals.total_net_etb.toLocaleString()} ETB
              </p>
            </div>
          </div>
          <p className="text-[11px] font-medium text-amber-950/80">
            {dict.harvest.analyticsOnlyNote}
          </p>
          {plot?.farmer_id && (
            <Link
              href={`/farmers/${plot.farmer_id}`}
              data-testid="goto-farmer-report"
              className="inline-block text-xs font-extrabold text-[#1a5338] underline"
            >
              {dict.orgs.farmerReportLink}
            </Link>
          )}
        </section>
      )}

      {seasonComparison.length > 0 && <SeasonComparisonCard rows={seasonComparison} />}

      {/* Plot History Timeline */}
      <section
        data-testid="harvest-history-timeline"
        className="soily-card p-4 space-y-3"
      >
        <h2 className="flex items-center gap-2 text-base font-extrabold text-stone-900">
          <History className="h-4.5 w-4.5 text-emerald-700" />
          <span>{dict.harvest.historyTitle}</span>
        </h2>

        {plan && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs">
            <span className="font-extrabold text-[#123826]">
              {plan.season} {plan.year} Plan:
            </span>{" "}
            <span className="font-bold text-stone-800">{plan.crop}</span>
          </div>
        )}

        {pendingDrafts.length > 0 && (
          <div className="space-y-2">
            {pendingDrafts.map((d) =>
              d.kind === "record_harvest" ? (
                <div
                  key={d.id}
                  data-testid={`harvest-draft-${d.id}`}
                  className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between font-extrabold text-amber-950">
                    <span>
                      {d.payload.season} {d.payload.year} · {d.payload.crop}
                    </span>
                    <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[10px]">
                      {dict.harvest.pendingSyncBadge}
                    </span>
                  </div>
                  <p className="text-stone-700 tabular-nums">{d.payload.yield_quintal} q</p>
                </div>
              ) : null
            )}
          </div>
        )}

        {harvests.length === 0 && pendingDrafts.length === 0 ? (
          <p className="text-xs text-stone-500">{dict.harvest.noHistory}</p>
        ) : (
          <div className="space-y-2.5 border-l-2 border-emerald-400 pl-3.5">
            {harvests.map((h) => {
              const revenue = Math.round(h.yield_quintal * h.price_etb_per_quintal);
              const net = Math.round(revenue - h.total_cost_etb);
              return (
                <div
                  key={h.id}
                  data-testid={`harvest-item-${h.id}`}
                  className="soily-card-subtle p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between font-extrabold text-stone-900">
                    <span>
                      {h.season} {h.year} · {h.crop}
                    </span>
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[#123826] tabular-nums">
                      {h.yield_quintal} q
                    </span>
                  </div>
                  {h.estimated_yield_quintal !== null && (
                    <p className="text-stone-600 tabular-nums">
                      <span className="font-semibold">{dict.harvest.actualVsEst}:</span>{" "}
                      {h.yield_quintal} q vs {h.estimated_yield_quintal} q
                    </p>
                  )}
                  <p className="text-stone-700 tabular-nums">
                    {dict.harvest.grossRevenue}: {revenue.toLocaleString()} ETB ·{" "}
                    <span className={net >= 0 ? "font-extrabold text-emerald-800" : "font-extrabold text-rose-700"}>
                      {dict.harvest.netReturn}: {net.toLocaleString()} ETB
                    </span>
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
