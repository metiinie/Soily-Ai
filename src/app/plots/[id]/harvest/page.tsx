"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, History, Wheat } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { VoiceOrTextInput } from "@/components/VoiceOrTextInput";
import type { HarvestRecord, Plot, Season, SeasonPlan } from "@/lib/types";

export default function HarvestPage() {
  const { id } = useParams<{ id: string }>();
  const { dict } = useApp();
  const router = useRouter();

  const [plot, setPlot] = useState<Plot | null>(null);
  const [plan, setPlan] = useState<SeasonPlan | null>(null);
  const [harvests, setHarvests] = useState<HarvestRecord[]>([]);

  const [yieldQ, setYieldQ] = useState("");
  const [totalCost, setTotalCost] = useState("");
  const [pricePerQ, setPricePerQ] = useState("");
  const [crop, setCrop] = useState("tef");
  const [season, setSeason] = useState<Season>("Meher");
  const [estYieldQ, setEstYieldQ] = useState("");

  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
          };
          setPlot(data.plot);
          setPlan(data.plan);
          setHarvests(data.harvests || []);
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

    setSaving(true);
    try {
      const res = await fetch(`/api/plots/${id}/harvest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          season,
          year: new Date().getFullYear(),
          crop,
          yield_quintal: y,
          total_cost_etb: c,
          price_etb_per_quintal: p,
          estimated_yield_quintal: est !== null && !Number.isNaN(est) ? est : null,
        }),
      });
      const data = (await res.json()) as { harvest?: HarvestRecord; error?: string };
      if (!res.ok || !data.harvest) {
        setError(data.error || "Could not save harvest");
        return;
      }

      setHarvests((prev) => [data.harvest!, ...prev]);
      setYieldQ("");
      setTotalCost("");
      setPricePerQ("");
      setEstYieldQ("");
      setSavedBanner(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Link
          href={`/plots/${id}`}
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-stone-300 bg-white"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-lg font-extrabold text-stone-900">{dict.harvest.title}</h1>
          <p className="text-xs text-stone-600">{plot?.name || ""}</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-stone-200 bg-white p-3.5">
          <div>
            <label className="mb-1 block text-xs font-bold text-stone-700">
              {dict.harvest.qCrop}
            </label>
            <input
              type="text"
              required
              value={crop}
              onChange={(e) => setCrop(e.target.value)}
              data-testid="harvest-crop-input"
              className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-stone-700">
              {dict.harvest.qSeason}
            </label>
            <select
              value={season}
              onChange={(e) => setSeason(e.target.value as Season)}
              className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm"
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

        <div className="rounded-2xl border border-stone-200 bg-white p-3.5">
          <label className="mb-1 block text-xs font-bold text-stone-700">
            {dict.harvest.qEstimate}
          </label>
          <input
            type="number"
            step="any"
            value={estYieldQ}
            onChange={(e) => setEstYieldQ(e.target.value)}
            placeholder="Optional"
            data-testid="harvest-est-input"
            className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-stone-50 px-3 text-base"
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
            className="flex items-center gap-2 rounded-xl bg-emerald-100 p-3 text-xs font-bold text-emerald-900"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>{dict.harvest.saved}</span>
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          data-testid="save-harvest-btn"
          className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-800 px-4 text-base font-extrabold text-white shadow-md"
        >
          <Wheat className="h-5 w-5" />
          <span>{saving ? dict.app.loading : dict.harvest.saveHarvest}</span>
        </button>
      </form>

      {/* Plot History Timeline */}
      <section
        data-testid="harvest-history-timeline"
        className="rounded-2xl border border-stone-200 bg-white p-4 space-y-3"
      >
        <h2 className="flex items-center gap-2 text-base font-extrabold text-stone-900">
          <History className="h-5 w-5 text-emerald-700" />
          <span>{dict.harvest.historyTitle}</span>
        </h2>

        {plan && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs">
            <span className="font-bold text-emerald-900">
              {plan.season} {plan.year} Plan:
            </span>{" "}
            <span className="font-semibold text-stone-800">{plan.crop}</span>
          </div>
        )}

        {harvests.length === 0 ? (
          <p className="text-xs text-stone-500">{dict.harvest.noHistory}</p>
        ) : (
          <div className="space-y-2.5 border-l-2 border-emerald-300 pl-3">
            {harvests.map((h) => {
              const revenue = Math.round(h.yield_quintal * h.price_etb_per_quintal);
              const net = Math.round(revenue - h.total_cost_etb);
              return (
                <div
                  key={h.id}
                  data-testid={`harvest-item-${h.id}`}
                  className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between font-extrabold text-stone-900">
                    <span>
                      {h.season} {h.year} · {h.crop}
                    </span>
                    <span className="text-emerald-800">{h.yield_quintal} q</span>
                  </div>
                  {h.estimated_yield_quintal !== null && (
                    <p className="text-stone-600">
                      <span className="font-semibold">{dict.harvest.actualVsEst}:</span>{" "}
                      {h.yield_quintal} q vs {h.estimated_yield_quintal} q
                    </p>
                  )}
                  <p className="text-stone-700">
                    {dict.harvest.grossRevenue}: {revenue.toLocaleString()} ETB ·{" "}
                    <span className={net >= 0 ? "font-bold text-emerald-800" : "font-bold text-rose-700"}>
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
