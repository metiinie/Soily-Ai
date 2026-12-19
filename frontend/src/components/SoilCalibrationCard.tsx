"use client";

import { useState, type FormEvent } from "react";
import { FlaskConical, Check } from "lucide-react";
import { useApp } from "./AppContext";
import { ConfidenceBadge } from "./ConfidenceBadge";
import type { PredictionLog, SoilCalibration } from "@/lib/types";

export function SoilCalibrationCard(props: {
  plotId: string;
  initialCalibrations: SoilCalibration[];
  initialPredictions: PredictionLog[];
}) {
  const { plotId, initialCalibrations, initialPredictions } = props;
  const { dict } = useApp();

  const [calibrations, setCalibrations] = useState<SoilCalibration[]>(initialCalibrations);
  const [sourceType, setSourceType] = useState<"lab" | "test_strip">("lab");
  const [ph, setPh] = useState("");
  const [oc, setOc] = useState("");
  const [nitrogen, setNitrogen] = useState("");
  const [phosphorus, setPhosphorus] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedOk(false);
    setError(null);
    try {
      const res = await fetch(`/api/plots/${plotId}/calibration`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source_type: sourceType,
          ph: ph ? Number(ph) : null,
          organic_carbon: oc ? Number(oc) : null,
          nitrogen: nitrogen ? Number(nitrogen) : null,
          phosphorus: phosphorus ? Number(phosphorus) : null,
          notes,
        }),
      });
      const data = (await res.json()) as { calibration?: SoilCalibration; error?: string };
      if (!res.ok || !data.calibration) {
        setError(data.error || "Could not save calibration");
        return;
      }
      setCalibrations((prev) => [data.calibration!, ...prev]);
      setPh("");
      setOc("");
      setNitrogen("");
      setPhosphorus("");
      setNotes("");
      setSavedOk(true);
    } catch {
      setError("Network error while saving calibration");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      data-testid="soil-calibration-card"
      className="soily-card p-4 space-y-3"
    >
      <div className="flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-emerald-100 text-[#123826]">
          <FlaskConical className="h-4 w-4" />
        </span>
        <h2 className="text-base font-extrabold text-stone-900">
          {dict.learning.calibrationTitle}
        </h2>
      </div>

      <form onSubmit={handleSubmit} className="space-y-2.5 text-xs">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#f2efe5] p-1">
          {(["lab", "test_strip"] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => setSourceType(kind)}
              data-testid={`calibration-source-${kind}`}
              className={`min-h-[38px] rounded-lg px-3 font-extrabold transition ${
                sourceType === kind
                  ? "bg-[#1a5338] text-white shadow-xs"
                  : "text-stone-700 hover:bg-white/60"
              }`}
            >
              {kind === "lab" ? dict.learning.sourceLab : dict.learning.sourceStrip}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            step="0.1"
            min="3"
            max="10"
            value={ph}
            onChange={(e) => setPh(e.target.value)}
            placeholder="pH (e.g. 6.1)"
            data-testid="cal-ph-input"
            className="soily-input min-h-[42px] px-3 tabular-nums"
          />
          <input
            type="number"
            step="0.1"
            min="0"
            value={oc}
            onChange={(e) => setOc(e.target.value)}
            placeholder="OC g/kg (e.g. 22.5)"
            data-testid="cal-oc-input"
            className="soily-input min-h-[42px] px-3 tabular-nums"
          />
          <input
            type="number"
            step="0.1"
            min="0"
            value={nitrogen}
            onChange={(e) => setNitrogen(e.target.value)}
            placeholder="N g/kg (optional)"
            data-testid="cal-n-input"
            className="soily-input min-h-[42px] px-3 tabular-nums"
          />
          <input
            type="number"
            step="0.1"
            min="0"
            value={phosphorus}
            onChange={(e) => setPhosphorus(e.target.value)}
            placeholder="P mg/kg (optional)"
            data-testid="cal-p-input"
            className="soily-input min-h-[42px] px-3 tabular-nums"
          />
        </div>

        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Lab / strip sample notes"
          className="soily-input w-full min-h-[42px] px-3"
        />

        {error && <p className="text-xs font-semibold text-rose-700">{error}</p>}

        <button
          type="submit"
          disabled={saving}
          data-testid="cal-submit-btn"
          className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#1a5338] px-3 font-extrabold text-white transition hover:bg-[#123826]"
        >
          {savedOk && <Check className="h-4 w-4 text-lime-300" />}
          <span>{saving ? dict.app.loading : dict.learning.calibrationSubmit}</span>
        </button>
      </form>

      {calibrations.length > 0 && (
        <div className="space-y-2 pt-1" data-testid="calibration-list">
          {calibrations.map((c) => (
            <div
              key={c.id}
              className="soily-card-subtle p-3 text-xs space-y-1.5"
            >
              <div className="flex items-center justify-between font-extrabold text-stone-900">
                <span>
                  {c.source_type === "lab" ? dict.learning.sourceLab : dict.learning.sourceStrip}
                </span>
                <span className="text-[11px] font-medium text-stone-500 tabular-nums">
                  {c.measured_at.slice(0, 10)}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(c.comparison_deltas).map(([prop, d]) => (
                  <span
                    key={prop}
                    className="rounded-lg bg-white border border-[#e5dfd0] px-2 py-0.5 text-[11px] tabular-nums"
                  >
                    <strong>{prop}</strong>: {d.measured}
                    {d.provider_estimate !== null
                      ? ` (est ${d.provider_estimate}, delta ${d.delta! >= 0 ? "+" : ""}${d.delta})`
                      : " (no provider baseline)"}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {initialPredictions.length > 0 && (
        <div className="space-y-1.5 pt-2.5 border-t border-[#e5dfd0]" data-testid="prediction-log-list">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-stone-500">
            {dict.learning.predictionLogTitle}
          </h3>
          {initialPredictions.slice(0, 5).map((p) => (
            <div
              key={p.id}
              className="soily-card-subtle flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
            >
              <div>
                <p className="font-bold text-stone-900">
                  {p.year} {p.season} · {p.crop}
                </p>
                <p className="text-[11px] text-stone-600 tabular-nums">
                  Est: {p.yield_range_q[0]}–{p.yield_range_q[1]} q · Actual:{" "}
                  {p.actual_yield_q !== null ? `${p.actual_yield_q} q` : dict.orgs.missing}
                </p>
                <p className="text-[10px] font-mono text-stone-400">
                  {p.model_version} · {p.estimated_at.slice(0, 10)}
                </p>
              </div>
              <ConfidenceBadge confidence={p.confidence} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
