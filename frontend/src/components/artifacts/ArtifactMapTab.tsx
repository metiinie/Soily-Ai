"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import {
  AlertCircle,
  Check,
  MapPin,
  MessageCircle,
  Pencil,
  RefreshCw,
  Ruler,
  Sprout,
  User,
} from "lucide-react";
import { useApp } from "@/components/AppContext";
import type { ChannelLink, Plot, PlotGeometry } from "@/lib/types";

const PlotMap = dynamic(() => import("@/components/PlotMap"), { ssr: false });

interface ArtifactMapTabProps {
  plot: Plot;
  isAgent?: boolean;
  channelLinks: ChannelLink[];
  onPlotUpdated: (updated: Plot) => void;
  onOpenChannels: () => void;
  onRerunAll: () => void;
  busy?: boolean;
}

export function ArtifactMapTab({
  plot,
  isAgent = false,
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
        setTimeout(() => setSavedMsg(false), 2200);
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

  const activeChannelsCount = channelLinks.filter((l) => l.status === "opted_in").length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <section data-testid="registered-context-card" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2
              className="font-display text-[26px] sm:text-[30px] font-normal leading-tight"
              style={{ color: "var(--text-primary)" }}
            >
              {plot.name}
            </h2>
            <p
              className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14.5px]"
              style={{ color: "var(--text-secondary)" }}
            >
              <span className="inline-flex items-center gap-1.5">
                <User className="h-4 w-4" style={{ color: "var(--accent)" }} />
                {plot.farmer_name || "Farmer"}
              </span>
              {plot.village_or_woreda && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4" style={{ color: "var(--text-muted)" }} />
                  {plot.village_or_woreda}
                </span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRerunAll}
              disabled={busy}
              className="btn-outline inline-flex min-h-[44px] items-center gap-2 px-4 text-[13.5px]"
            >
              <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh soil & plan</span>
            </button>
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              data-testid="edit-plot-toggle-btn"
              className="btn-primary inline-flex min-h-[44px] items-center gap-2 px-5 text-[13.5px]"
            >
              <Pencil className="h-4 w-4" />
              <span>{editing ? dict.app.cancel : "Edit plot"}</span>
            </button>
          </div>
        </div>

        {/* Big farmer-friendly 4-stat summary strip */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(155px,1fr))] gap-3">
          <div className="surface-panel p-4 space-y-1">
            <p className="inline-flex items-center gap-1.5 text-[12px] font-medium" style={{ color: "var(--text-muted)" }}>
              <Ruler className="h-3.5 w-3.5" />
              Plot Size
            </p>
            <p className="text-[24px] font-semibold tabular-nums leading-tight" style={{ color: "var(--text-primary)" }}>
              {plot.area_ha} <span className="text-[14px] font-normal" style={{ color: "var(--text-muted)" }}>{dict.home.areaUnit}</span>
            </p>
          </div>

          <div className="surface-panel p-4 space-y-1">
            <p className="inline-flex items-center gap-1.5 text-[12px] font-medium" style={{ color: "var(--text-muted)" }}>
              <Sprout className="h-3.5 w-3.5" />
              {dict.home.lastCropLabel}
            </p>
            <p className="text-[19px] font-semibold capitalize leading-snug truncate" style={{ color: "var(--text-primary)" }}>
              {plot.last_crop || "Not set"}
            </p>
          </div>

          <div className="surface-panel p-4 space-y-1">
            <p className="text-[12px] font-medium" style={{ color: "var(--text-muted)" }}>
              Inputs Used
            </p>
            <p className="text-[16px] font-medium leading-snug line-clamp-2" style={{ color: "var(--text-primary)" }}>
              {plot.inputs_used || "None recorded"}
            </p>
          </div>

          <div className="surface-panel p-4 space-y-1">
            <p className="text-[12px] font-medium" style={{ color: "var(--text-muted)" }}>
              Known Problems
            </p>
            <p className="text-[16px] font-medium leading-snug line-clamp-2" style={{ color: "var(--text-primary)" }}>
              {plot.problems || "None reported"}
            </p>
          </div>
        </div>

        {savedMsg && (
          <p className="inline-flex items-center gap-1.5 text-[13px] font-medium" style={{ color: "var(--accent)" }}>
            <Check className="h-4 w-4" />
            <span>Changes saved</span>
          </p>
        )}
      </section>

      {/* Edit form or Large Interactive Map */}
      {editing ? (
        <form onSubmit={handleSave} className="surface-panel p-5 sm:p-6 space-y-4">
          <h3 className="text-[16px] font-semibold" style={{ color: "var(--text-primary)" }}>
            Edit Plot Details & Location
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label className="text-[13px] font-medium" style={{ color: "var(--text-secondary)" }}>
                {dict.register.plotName}
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="input-minimal w-full h-11 px-3.5 text-[15px]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[13px] font-medium" style={{ color: "var(--text-secondary)" }}>
                {dict.register.areaLabel}
              </label>
              <input
                type="number"
                step="any"
                value={areaHa}
                onChange={(e) => setAreaHa(e.target.value)}
                className="input-minimal w-full h-11 px-3.5 text-[15px] tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[13px] font-medium" style={{ color: "var(--text-secondary)" }}>
                {dict.home.lastCropLabel}
              </label>
              <input
                value={lastCrop}
                onChange={(e) => setLastCrop(e.target.value)}
                className="input-minimal w-full h-11 px-3.5 text-[15px]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[13px] font-medium" style={{ color: "var(--text-secondary)" }}>
                {dict.register.qInputsUsed}
              </label>
              <input
                value={inputsUsed}
                onChange={(e) => setInputsUsed(e.target.value)}
                className="input-minimal w-full h-11 px-3.5 text-[15px]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[13px] font-medium" style={{ color: "var(--text-secondary)" }}>
              {dict.register.qProblems}
            </label>
            <input
              value={problems}
              onChange={(e) => setProblems(e.target.value)}
              className="input-minimal w-full h-11 px-3.5 text-[15px]"
            />
          </div>

          <PlotMap
            heightClass="h-80 sm:h-96"
            geometry={geometry}
            onGeometryChange={(g, a) => {
              setGeometry(g);
              if (a && a > 0) setAreaHa(String(a));
            }}
          />

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="btn-outline min-h-[44px] px-5 text-[14px]"
            >
              {dict.app.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary min-h-[44px] px-6 text-[14px]"
            >
              {saving ? dict.app.loading : dict.app.save}
            </button>
          </div>
        </form>
      ) : (
        <section className="surface-panel p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[15px] font-semibold" style={{ color: "var(--text-primary)" }}>
              Plot Location & Boundary Map
            </h3>
            <span className="text-[12px]" style={{ color: "var(--text-muted)" }}>
              Tap map to adjust boundary
            </span>
          </div>
          <PlotMap
            heightClass="h-80 sm:h-[400px]"
            geometry={plot.geometry}
            onGeometryChange={(g, a) => {
              setGeometry(g);
              if (a && a > 0) setAreaHa(String(a));
              setEditing(true);
            }}
          />
        </section>
      )}

      {/* Field Follow-up + Channels side by side */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="surface-panel p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="inline-flex items-center gap-2 text-[15px] font-semibold" style={{ color: "var(--text-primary)" }}>
                <AlertCircle
                  className="h-4.5 w-4.5"
                  style={{ color: plot.needs_visit ? "var(--warn)" : "var(--text-muted)" }}
                />
                {isAgent
                  ? dict.home.needsVisitBadge
                  : plot.needs_visit
                    ? dict.roleUi.visitRequested
                    : dict.roleUi.requestVisit}
              </p>
              <p className="text-[13px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                {isAgent
                  ? "Flag this plot so a development agent knows to visit in person."
                  : "Ask a development agent to visit and check this plot."}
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
              className="min-h-[42px] shrink-0 rounded-full px-4 text-[13px] font-semibold transition"
              style={
                plot.needs_visit
                  ? { backgroundColor: "var(--warn)", color: "#ffffff" }
                  : { backgroundColor: "var(--bg-subtle)", color: "var(--text-primary)" }
              }
            >
              {plot.needs_visit
                ? isAgent
                  ? dict.agent.clearNeedsVisit
                  : dict.roleUi.visitRequested
                : isAgent
                  ? dict.agent.markNeedsVisit
                  : dict.roleUi.requestVisit}
            </button>
          </div>

          {plot.needs_visit && (
            <div className="flex gap-2 pt-1">
              <input
                type="text"
                value={visitNote}
                onChange={(e) => setVisitNote(e.target.value)}
                placeholder="Write a short visit note..."
                className="input-minimal flex-1 h-11 px-3.5 text-[14px]"
              />
              <button
                type="button"
                onClick={() =>
                  void patchPlot({
                    needs_visit: true,
                    needs_visit_note: visitNote.trim() || null,
                  })
                }
                className="btn-outline min-h-[44px] px-4 text-[13px]"
              >
                {dict.app.save}
              </button>
            </div>
          )}
        </section>

        <section className="surface-panel p-5 flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-2 text-[15px] font-semibold" style={{ color: "var(--text-primary)" }}>
              <MessageCircle className="h-4.5 w-4.5" style={{ color: "var(--accent)" }} />
              Telegram, SMS & Voice Alerts
            </p>
            <p className="text-[13px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              {activeChannelsCount > 0
                ? `${activeChannelsCount} phone channel(s) actively receiving alerts and harvest prompts.`
                : "Link a phone number so the farmer gets voice alerts without opening the app."}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenChannels}
            className="btn-outline min-h-[44px] w-full sm:w-fit px-5 text-[13.5px]"
          >
            Manage phone links
          </button>
        </section>
      </div>
    </div>
  );
}
