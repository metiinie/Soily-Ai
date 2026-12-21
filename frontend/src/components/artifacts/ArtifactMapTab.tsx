"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Check, MessageCircle, Pencil, RefreshCw } from "lucide-react";
import { useApp } from "@/components/AppContext";
import type { ChannelLink, Plot, PlotGeometry } from "@/lib/types";

const PlotMap = dynamic(() => import("@/components/PlotMap"), { ssr: false });

interface ArtifactMapTabProps {
  plot: Plot;
  channelLinks: ChannelLink[];
  onPlotUpdated: (updated: Plot) => void;
  onOpenChannels: () => void;
  onRerunAll: () => void;
  busy?: boolean;
}

export function ArtifactMapTab({
  plot,
  channelLinks,
  onPlotUpdated,
  onOpenChannels,
  onRerunAll,
  busy = false,
}: ArtifactMapTabProps) {
  const { dict } = useApp();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(plot.name);
  const [areaHa, setAreaHa] = useState(String(plot.area_ha));
  const [lastCrop, setLastCrop] = useState(plot.last_crop);
  const [inputsUsed, setInputsUsed] = useState(plot.inputs_used);
  const [problems, setProblems] = useState(plot.problems);
  const [geometry, setGeometry] = useState<PlotGeometry>(plot.geometry);
  const [visitNote, setVisitNote] = useState(plot.needs_visit_note || "");
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);

  const patchPlot = async (payload: Record<string, unknown>) => {
    setSaving(true);
    setSavedMsg(false);
    try {
      const res = await fetch(`/api/plots/${plot.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = (await res.json()) as { plot: Plot };
        onPlotUpdated(data.plot);
        window.dispatchEvent(new CustomEvent("soily-plots-changed"));
        setSavedMsg(true);
        setTimeout(() => setSavedMsg(false), 2000);
        return true;
      }
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await patchPlot({
      name: name.trim() || plot.name,
      area_ha: Number(areaHa) > 0 ? Number(areaHa) : plot.area_ha,
      last_crop: lastCrop.trim(),
      inputs_used: inputsUsed.trim(),
      problems: problems.trim(),
      geometry,
    });
    if (ok) setEditing(false);
  };

  return (
    <div className="space-y-6">
      <section data-testid="registered-context-card" className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-[15px] font-medium" style={{ color: "var(--text-primary)" }}>
              {plot.name}
            </h3>
            <p className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
              {plot.farmer_name || "Farmer"}
              {plot.village_or_woreda ? ` · ${plot.village_or_woreda}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            data-testid="edit-plot-toggle-btn"
            className="btn-outline inline-flex h-8 items-center gap-1.5 px-3 text-[12px]"
          >
            <Pencil className="h-3 w-3" />
            <span>{editing ? dict.app.cancel : "Edit"}</span>
          </button>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-y border-[var(--border-subtle)] py-3.5 text-[12.5px]">
          <div>
            <dt style={{ color: "var(--text-muted)" }}>Area</dt>
            <dd className="font-medium tabular-nums" style={{ color: "var(--text-primary)" }}>
              {plot.area_ha} {dict.home.areaUnit}
            </dd>
          </div>
          <div>
            <dt style={{ color: "var(--text-muted)" }}>{dict.home.lastCropLabel}</dt>
            <dd className="font-medium" style={{ color: "var(--text-primary)" }}>
              {plot.last_crop || "—"}
            </dd>
          </div>
          <div>
            <dt style={{ color: "var(--text-muted)" }}>{dict.register.qInputsUsed}</dt>
            <dd className="font-medium" style={{ color: "var(--text-primary)" }}>
              {plot.inputs_used || "—"}
            </dd>
          </div>
          <div>
            <dt style={{ color: "var(--text-muted)" }}>{dict.register.qProblems}</dt>
            <dd className="font-medium" style={{ color: "var(--text-primary)" }}>
              {plot.problems || "—"}
            </dd>
          </div>
        </dl>

        {savedMsg && (
          <p className="inline-flex items-center gap-1 text-[11px] font-medium" style={{ color: "var(--accent)" }}>
            <Check className="h-3 w-3" />
            <span>Saved</span>
          </p>
        )}
      </section>

      {editing ? (
        <form onSubmit={handleSave} className="surface-subtle p-4 space-y-3 text-[12px]">
          <div>
            <label className="mb-1 block" style={{ color: "var(--text-secondary)" }}>
              {dict.register.plotName}
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="input-minimal w-full h-9 px-3 text-[13px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block" style={{ color: "var(--text-secondary)" }}>
                {dict.register.areaLabel}
              </label>
              <input
                type="number"
                step="any"
                value={areaHa}
                onChange={(e) => setAreaHa(e.target.value)}
                className="input-minimal w-full h-9 px-3 text-[13px] tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block" style={{ color: "var(--text-secondary)" }}>
                {dict.home.lastCropLabel}
              </label>
              <input
                value={lastCrop}
                onChange={(e) => setLastCrop(e.target.value)}
                className="input-minimal w-full h-9 px-3 text-[13px]"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block" style={{ color: "var(--text-secondary)" }}>
              {dict.register.qInputsUsed}
            </label>
            <input
              value={inputsUsed}
              onChange={(e) => setInputsUsed(e.target.value)}
              className="input-minimal w-full h-9 px-3 text-[13px]"
            />
          </div>
          <div>
            <label className="mb-1 block" style={{ color: "var(--text-secondary)" }}>
              {dict.register.qProblems}
            </label>
            <input
              value={problems}
              onChange={(e) => setProblems(e.target.value)}
              className="input-minimal w-full h-9 px-3 text-[13px]"
            />
          </div>
          <div className="rounded-xl overflow-hidden border border-[var(--border-subtle)]">
            <PlotMap
              geometry={geometry}
              onGeometryChange={(g, a) => {
                setGeometry(g);
                if (a && a > 0) setAreaHa(String(a));
              }}
            />
          </div>
          <div className="flex items-center gap-2 pt-1">
            <button type="submit" disabled={saving} className="btn-primary h-9 px-4 text-[12px]">
              {saving ? dict.app.loading : dict.app.save}
            </button>
            <button
              type="button"
              onClick={onRerunAll}
              disabled={busy}
              className="btn-outline inline-flex h-9 items-center gap-1.5 px-3 text-[12px]"
            >
              <RefreshCw className={`h-3 w-3 ${busy ? "animate-spin" : ""}`} />
              <span>Refresh soil & plan</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="rounded-2xl overflow-hidden border border-[var(--border-subtle)]">
          <PlotMap
            geometry={plot.geometry}
            onGeometryChange={(g, a) => {
              setGeometry(g);
              if (a && a > 0) setAreaHa(String(a));
              setEditing(true);
            }}
          />
        </div>
      )}

      <section className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[13px] font-medium" style={{ color: "var(--text-primary)" }}>
              {dict.home.needsVisitBadge}
            </p>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              Flag this plot for field follow-up.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            data-testid="toggle-needs-visit-btn"
            onClick={() =>
              void patchPlot({
                needs_visit: !plot.needs_visit,
                needs_visit_note: !plot.needs_visit ? visitNote.trim() || null : null,
              })
            }
            className="rounded-full px-3.5 py-1.5 text-[11px] font-medium transition"
            style={
              plot.needs_visit
                ? { backgroundColor: "var(--warn)", color: "#ffffff" }
                : { backgroundColor: "var(--bg-subtle)", color: "var(--text-secondary)" }
            }
          >
            {plot.needs_visit ? "Flagged" : "Flag"}
          </button>
        </div>

        {plot.needs_visit && (
          <div className="flex gap-2">
            <input
              type="text"
              value={visitNote}
              onChange={(e) => setVisitNote(e.target.value)}
              placeholder="Visit note..."
              className="input-minimal flex-1 h-8.5 px-3 text-[12px]"
            />
            <button
              type="button"
              onClick={() =>
                void patchPlot({ needs_visit: true, needs_visit_note: visitNote.trim() || null })
              }
              className="btn-outline h-8.5 px-3 text-[12px]"
            >
              {dict.app.save}
            </button>
          </div>
        )}
      </section>

      <section className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-4">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[13px] font-medium" style={{ color: "var(--text-primary)" }}>
            <MessageCircle className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
            <span>Telegram / SMS / IVR</span>
          </p>
          <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
            {channelLinks.length > 0
              ? `${channelLinks.filter((l) => l.status === "opted_in").length} active link(s)`
              : "No phone linked yet"}
          </p>
        </div>
        <button type="button" onClick={onOpenChannels} className="btn-outline h-8 px-3.5 text-[12px]">
          Manage
        </button>
      </section>
    </div>
  );
}
