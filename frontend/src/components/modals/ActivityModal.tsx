"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { VoiceOrTextInput } from "@/components/ui/VoiceOrTextInput";
import type { ActivityType, Plot, Season, SeasonActivity, SeasonPlan } from "@/lib/types";

interface ActivityModalProps {
  plot: Plot;
  plan: SeasonPlan | null;
  onClose: () => void;
  onSaved: (activity: SeasonActivity) => void;
}

export function ActivityModal({ plot, plan, onClose, onSaved }: ActivityModalProps) {
  const { dict } = useApp();
  const [season, setSeason] = useState<Season>(plan?.season || "Meher");
  const [crop, setCrop] = useState(plan?.crop || plot.last_crop || "tef");
  const [activityType, setActivityType] = useState<ActivityType>("planting");
  const [plantingDate, setPlantingDate] = useState("");
  const [inputType, setInputType] = useState("");
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/plots/${plot.id}/activities`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          season,
          year: new Date().getFullYear(),
          crop: crop.trim() || "tef",
          planting_date: plantingDate || null,
          activity_type: activityType,
          input_type: inputType.trim(),
          amount: amount.trim(),
          activity_date: new Date().toISOString().slice(0, 10),
          notes: notes.trim(),
        }),
      });
      const data = (await res.json()) as { activity?: SeasonActivity; error?: string };
      if (!res.ok || !data.activity) {
        setError(data.error || "Could not log activity.");
        return;
      }
      onSaved(data.activity);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <button type="button" onClick={onClose} className="fixed inset-0 bg-black/40 backdrop-blur-[2px]" aria-label="Close modal" />
      <div
        className="relative z-10 w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-[var(--border-strong)] shadow-2xl overflow-hidden animate-slide-up-sheet sm:animate-fade-up"
        style={{ backgroundColor: "var(--bg-elevated)", color: "var(--text-primary)" }}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <div>
            <h2 className="text-[15px] font-medium">Log season activity</h2>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>{plot.name}</p>
          </div>
          <button type="button" onClick={onClose} className="btn-ghost flex h-8 w-8 items-center justify-center rounded-full">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 max-h-[80dvh] overflow-y-auto text-[13px]">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[12px]" style={{ color: "var(--text-secondary)" }}>Activity</label>
              <select
                value={activityType}
                onChange={(e) => setActivityType(e.target.value as ActivityType)}
                className="input-minimal w-full h-10 px-3"
              >
                <option value="planting">Planting</option>
                <option value="fertilizer">Fertilizer</option>
                <option value="weeding">Weeding</option>
                <option value="compost">Compost</option>
                <option value="irrigation">Irrigation</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[12px]" style={{ color: "var(--text-secondary)" }}>Season</label>
              <select
                value={season}
                onChange={(e) => setSeason(e.target.value as Season)}
                className="input-minimal w-full h-10 px-3"
              >
                <option value="Meher">{dict.plan.seasonMeher}</option>
                <option value="Belg">{dict.plan.seasonBelg}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[12px]" style={{ color: "var(--text-secondary)" }}>Crop</label>
              <input value={crop} onChange={(e) => setCrop(e.target.value)} className="input-minimal w-full h-10 px-3" />
            </div>
            <div>
              <label className="mb-1 block text-[12px]" style={{ color: "var(--text-secondary)" }}>Planting date</label>
              <input
                type="date"
                value={plantingDate}
                onChange={(e) => setPlantingDate(e.target.value)}
                className="input-minimal w-full h-10 px-3"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[12px]" style={{ color: "var(--text-secondary)" }}>Input type</label>
              <input
                value={inputType}
                onChange={(e) => setInputType(e.target.value)}
                placeholder="e.g. NPS, Urea"
                className="input-minimal w-full h-10 px-3"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px]" style={{ color: "var(--text-secondary)" }}>Amount</label>
              <input
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="e.g. 50 kg"
                className="input-minimal w-full h-10 px-3"
              />
            </div>
          </div>

          <VoiceOrTextInput
            label="Notes"
            value={notes}
            onChange={setNotes}
            hintKey="explain"
            placeholder="Optional voice or text note"
          />

          {error && <p className="text-[12px]" style={{ color: "var(--danger)" }}>{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="btn-outline h-10 px-4">
              {dict.app.cancel}
            </button>
            <button type="submit" disabled={saving} className="btn-primary h-10 px-5">
              {saving ? dict.app.loading : dict.app.save}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
