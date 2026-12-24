"use client";

import { useState } from "react";
import { Check, CloudOff, X } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { VoiceOrTextInput } from "@/components/ui/VoiceOrTextInput";
import {
  clearActiveDraftId,
  enqueueHarvestDraft,
  getOrCreateActiveDraftId,
  isAmbiguousGatewayStatus,
  isLikelyNetworkError,
} from "@/lib/offline-sync";
import type { HarvestRecord, Plot, PlotHarvestSummary, Season, SeasonPlan } from "@/lib/types";

interface HarvestModalProps {
  plot: Plot;
  plan: SeasonPlan | null;
  onClose: () => void;
  onSaved: (harvest: HarvestRecord, summary?: PlotHarvestSummary) => void;
}

export function HarvestModal({ plot, plan, onClose, onSaved }: HarvestModalProps) {
  const { dict } = useApp();
  const [crop, setCrop] = useState(plan?.crop || plot.last_crop || "tef");
  const [season, setSeason] = useState<Season>(plan?.season || "Meher");
  const [yieldQ, setYieldQ] = useState("");
  const [totalCost, setTotalCost] = useState("");
  const [pricePerQ, setPricePerQ] = useState("");
  const [estYieldQ, setEstYieldQ] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedOffline, setSavedOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const y = parseFloat(yieldQ);
    const c = parseFloat(totalCost);
    const p = parseFloat(pricePerQ);
    if (Number.isNaN(y) || Number.isNaN(c) || Number.isNaN(p)) {
      setError("Enter valid numbers for yield, cost, and selling price.");
      return;
    }
    const est = estYieldQ.trim() ? parseFloat(estYieldQ) : null;
    const draftScopeKey = `harvest:${plot.id}`;
    const clientDraftId = getOrCreateActiveDraftId(draftScopeKey);
    const body = {
      client_draft_id: clientDraftId,
      season,
      year: new Date().getFullYear(),
      crop: crop.trim() || "tef",
      yield_quintal: y,
      total_cost_etb: c,
      price_etb_per_quintal: p,
      estimated_yield_quintal: est !== null && !Number.isNaN(est) ? est : null,
    };

    const queueOffline = async (opts?: { initialStatus?: "pending" | "failed"; lastError?: string }) => {
      try {
        await enqueueHarvestDraft({ plot_id: plot.id, plot_name: plot.name, ...body }, opts);
        clearActiveDraftId(draftScopeKey);
        setSavedOffline(true);
      } catch (storageErr) {
        setError(
          storageErr instanceof Error
            ? storageErr.message
            : "Could not store offline harvest draft — free device storage or retry online."
        );
      }
    };

    setSaving(true);
    try {
      const res = await fetch(`/api/plots/${plot.id}/harvest`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-idempotency-key": clientDraftId,
        },
        body: JSON.stringify(body),
      });
      if (isAmbiguousGatewayStatus(res.status)) {
        await queueOffline({
          initialStatus: "failed",
          lastError: `Gateway timeout/error (${res.status}) — saved for safe retry`,
        });
        return;
      }
      const data = (await res.json()) as {
        harvest?: HarvestRecord;
        harvest_summary?: PlotHarvestSummary;
        error?: string;
      };
      if (!res.ok || !data.harvest) {
        setError(data.error || "Could not save harvest.");
        return;
      }
      clearActiveDraftId(draftScopeKey);
      onSaved(data.harvest, data.harvest_summary);
      onClose();
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        await queueOffline();
      } else {
        setError("Network error. Retry will safely reuse the same submission ID.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <button
        type="button"
        onClick={onClose}
        aria-label="Close modal"
        className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
      />
      <div
        className="relative z-10 w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-[var(--border-strong)] shadow-2xl overflow-hidden animate-slide-up-sheet sm:animate-fade-up"
        style={{ backgroundColor: "var(--bg-elevated)", color: "var(--text-primary)" }}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <div>
            <h2 className="text-[15px] font-medium">{dict.harvest.title}</h2>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>{plot.name}</p>
          </div>
          <button type="button" onClick={onClose} className="btn-ghost flex h-8 w-8 items-center justify-center rounded-full">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 max-h-[80dvh] overflow-y-auto">
          {savedOffline ? (
            <div data-testid="harvest-offline-saved" className="surface-subtle p-5 space-y-3 text-center">
              <CloudOff className="mx-auto h-6 w-6" style={{ color: "var(--warn)" }} />
              <p className="text-[13px] font-medium">{dict.app.savedOfflineBanner}</p>
              <button type="button" onClick={onClose} className="btn-primary h-9 px-5 text-[13px]">
                Done
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[12px]" style={{ color: "var(--text-secondary)" }}>
                    {dict.harvest.qCrop}
                  </label>
                  <input
                    required
                    value={crop}
                    onChange={(e) => setCrop(e.target.value)}
                    data-testid="harvest-crop-input"
                    className="input-minimal w-full h-10 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px]" style={{ color: "var(--text-secondary)" }}>
                    {dict.harvest.qSeason}
                  </label>
                  <select
                    value={season}
                    onChange={(e) => setSeason(e.target.value as Season)}
                    className="input-minimal w-full h-10 px-3 text-sm"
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

              <div className="space-y-1">
                <label className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                  {dict.harvest.qEstimate}
                </label>
                <input
                  type="number"
                  step="any"
                  value={estYieldQ}
                  onChange={(e) => setEstYieldQ(e.target.value)}
                  placeholder="Optional"
                  data-testid="harvest-est-input"
                  className="input-minimal w-full h-10 px-3 text-sm tabular-nums"
                />
              </div>

              {error && (
                <p className="text-[12px]" style={{ color: "var(--danger)" }}>{error}</p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={onClose} className="btn-outline h-10 px-4 text-[13px]">
                  {dict.app.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  data-testid="save-harvest-btn"
                  className="btn-primary inline-flex h-10 items-center gap-1.5 px-5 text-[13px]"
                >
                  <Check className="h-4 w-4" />
                  <span>{saving ? dict.app.loading : dict.harvest.saveHarvest}</span>
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
