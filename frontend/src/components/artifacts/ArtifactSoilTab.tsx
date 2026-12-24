"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, FlaskConical, RefreshCw, Upload } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { ConfidenceDot } from "@/components/ui/ConfidenceDot";
import { ListenButton } from "@/components/ui/ListenButton";
import type { Confidence, SoilCalibration, SoilSnapshot } from "@/lib/types";

interface ArtifactSoilTabProps {
  plotId: string;
  snapshot: SoilSnapshot | null;
  calibrations: SoilCalibration[];
  photoPath?: string | null;
  isAgent?: boolean;
  busy?: boolean;
  onRefreshSnapshot: () => Promise<void> | void;
  onSnapshotUpdated: (snap: SoilSnapshot) => void;
  onCalibrationAdded: (cal: SoilCalibration) => void;
  onUploadPhotoClick?: () => void;
}

const PROPERTY_ORDER = [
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

export function ArtifactSoilTab({
  plotId,
  snapshot,
  calibrations,
  photoPath,
  isAgent = false,
  busy = false,
  onRefreshSnapshot,
  onSnapshotUpdated,
  onCalibrationAdded,
  onUploadPhotoClick,
}: ArtifactSoilTabProps) {
  const { dict } = useApp();

  const [showAllMetrics, setShowAllMetrics] = useState(isAgent);
  const [cueColour, setCueColour] = useState(snapshot?.photo_cues?.colour || "Dark brown");
  const [cueSurface, setCueSurface] = useState(
    snapshot?.photo_cues?.surface_condition || "Crumbly / tilled"
  );
  const [cueErosion, setCueErosion] = useState(
    snapshot?.photo_cues?.erosion_signs || "None visible"
  );
  const [cueConfidence, setCueConfidence] = useState<Confidence>(
    snapshot?.photo_cues?.confidence || "low"
  );
  const [savingCues, setSavingCues] = useState(false);
  const [cuesSaved, setCuesSaved] = useState(false);
  const lastSnapshotIdRef = useRef<string | null>(snapshot?.id ?? null);

  useEffect(() => {
    setShowAllMetrics(isAgent);
  }, [isAgent]);

  useEffect(() => {
    if (!snapshot || snapshot.id === lastSnapshotIdRef.current) return;
    lastSnapshotIdRef.current = snapshot.id;
    if (snapshot.photo_cues) {
      setCueColour(snapshot.photo_cues.colour || "Dark brown");
      setCueSurface(snapshot.photo_cues.surface_condition || "Crumbly / tilled");
      setCueErosion(snapshot.photo_cues.erosion_signs || "None visible");
      setCueConfidence(snapshot.photo_cues.confidence || "low");
    }
  }, [snapshot]);

  const [calSource, setCalSource] = useState<"lab" | "test_strip">("lab");
  const [calPh, setCalPh] = useState("");
  const [calOc, setCalOc] = useState("");
  const [calNotes, setCalNotes] = useState("");
  const [savingCal, setSavingCal] = useState(false);
  const [calError, setCalError] = useState<string | null>(null);

  const propLabels: Record<string, string> = dict.snapshot.properties as Record<string, string>;

  const getPlainCue = (key: string, val: number | string): { text: string; warn: boolean } | null => {
    if (key === "ph" && typeof val === "number") {
      if (val < 5.5) return { text: dict.roleUi.phAcidic, warn: true };
      if (val <= 7.6) return { text: dict.roleUi.phBalanced, warn: false };
      return { text: dict.roleUi.phAlkaline, warn: true };
    }
    if (key === "organic_carbon" && typeof val === "number") {
      if (val < 12) return { text: dict.roleUi.ocLow, warn: true };
      return { text: dict.roleUi.ocGood, warn: false };
    }
    return null;
  };

  const handleSaveCues = async () => {
    setSavingCues(true);
    setCuesSaved(false);
    try {
      const res = await fetch(`/api/plots/${plotId}/snapshot`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          indicative: true,
          colour: cueColour,
          surface_condition: cueSurface,
          erosion_signs: cueErosion,
          confidence: cueConfidence,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { snapshot: SoilSnapshot };
        onSnapshotUpdated(data.snapshot);
        setCuesSaved(true);
        setTimeout(() => setCuesSaved(false), 2000);
      }
    } finally {
      setSavingCues(false);
    }
  };

  const handleAddCalibration = async (e: React.FormEvent) => {
    e.preventDefault();
    setCalError(null);
    const phNum = calPh.trim() ? Number(calPh) : null;
    const ocNum = calOc.trim() ? Number(calOc) : null;
    if (phNum === null && ocNum === null) {
      setCalError("Enter pH or organic carbon value.");
      return;
    }
    setSavingCal(true);
    try {
      const res = await fetch(`/api/plots/${plotId}/calibration`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source_type: calSource,
          ph: phNum,
          organic_carbon: ocNum,
          notes: calNotes.trim(),
        }),
      });
      const data = (await res.json()) as { calibration?: SoilCalibration; error?: string };
      if (!res.ok || !data.calibration) {
        setCalError(data.error || "Could not save calibration.");
        return;
      }
      onCalibrationAdded(data.calibration);
      setCalPh("");
      setCalOc("");
      setCalNotes("");
    } finally {
      setSavingCal(false);
    }
  };

  const snapshotListenText = snapshot
    ? `${dict.snapshot.title}, ${dict.snapshot.depthLabel}. ` +
      PROPERTY_ORDER.slice(0, 3)
        .map((k) => {
          const v = snapshot.properties[k];
          return v ? `${propLabels[k] || k} ${v.value} ${v.unit}` : "";
        })
        .filter(Boolean)
        .join(", ")
    : "";

  const visibleKeys = showAllMetrics
    ? PROPERTY_ORDER
    : (["ph", "organic_carbon", "texture", "nitrogen"] as const);

  return (
    <div className="space-y-6">
      <section data-testid="soil-snapshot-card" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2
              className="font-display text-[26px] sm:text-[30px] font-normal leading-tight"
              style={{ color: "var(--text-primary)" }}
            >
              {dict.snapshot.title}
            </h2>
            <p className="text-[13.5px]" style={{ color: "var(--text-secondary)" }}>
              {dict.snapshot.depthLabel}
              {snapshot ? ` · ${dict.snapshot.sourceLabel}: ${snapshot.source}` : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {snapshot && <ListenButton text={snapshotListenText} />}
            <button
              type="button"
              disabled={busy}
              onClick={() => void onRefreshSnapshot()}
              className="btn-outline inline-flex min-h-[40px] items-center gap-2 px-4 text-[13.5px]"
            >
              <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
              <span>{dict.snapshot.refresh}</span>
            </button>
          </div>
        </div>

        {!snapshot ? (
          <div className="surface-panel p-8 text-center text-[14.5px]" style={{ color: "var(--text-secondary)" }}>
            {dict.snapshot.errorBanner}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-[repeat(auto-fit,minmax(195px,1fr))] gap-3">
              {visibleKeys.map((key) => {
                const prop = snapshot.properties[key];
                if (!prop) return null;
                const cue = getPlainCue(key, prop.value);
                return (
                  <div
                    key={key}
                    data-testid={`soil-prop-${key}`}
                    className="surface-panel p-4 flex flex-col justify-between gap-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-medium" style={{ color: "var(--text-secondary)" }}>
                        {propLabels[key] || key}
                      </span>
                      <ConfidenceDot level={prop.confidence} compact />
                    </div>

                    <div className="space-y-1">
                      <p
                        className="text-[24px] font-semibold tabular-nums leading-tight"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {prop.value}{" "}
                        <span className="text-[13px] font-normal" style={{ color: "var(--text-muted)" }}>
                          {prop.unit}
                        </span>
                      </p>
                      {cue && (
                        <p
                          className="text-[12.5px] font-medium leading-snug"
                          style={{ color: cue.warn ? "var(--warn)" : "var(--accent)" }}
                        >
                          {cue.text}
                        </p>
                      )}
                      {showAllMetrics &&
                        prop.uncertainty !== null &&
                        prop.uncertainty !== undefined &&
                        prop.uncertainty !== "derived" && (
                          <p className="text-[11.5px] tabular-nums" style={{ color: "var(--text-muted)" }}>
                            ±{prop.uncertainty} {prop.unit}
                          </p>
                        )}
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShowAllMetrics((v) => !v)}
              className="btn-ghost px-3 py-1.5 text-[12.5px] font-medium"
              style={{ color: "var(--accent)" }}
            >
              {showAllMetrics ? "Simple view" : dict.roleUi.soilDetailsToggle}
            </button>
          </div>
        )}
      </section>

      {/* Photo + Indicative Visual Cues */}
      <section data-testid="photo-cues-card" className="surface-panel p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="inline-flex items-center gap-2 text-[17px] font-semibold" style={{ color: "var(--text-primary)" }}>
              <Camera className="h-4.5 w-4.5" style={{ color: "var(--accent)" }} />
              {dict.snapshot.cuesTitle}
            </h3>
            <p className="text-[13px]" style={{ color: "var(--text-secondary)" }}>
              {dict.snapshot.indicativeBadge}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {snapshot?.photo_cues && (
              <ConfidenceDot level={snapshot.photo_cues.confidence} testId="photo-cues-confidence" />
            )}
            {onUploadPhotoClick && (
              <button
                type="button"
                onClick={onUploadPhotoClick}
                className="btn-outline inline-flex min-h-[36px] items-center gap-1.5 px-3 text-[12.5px]"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{dict.register.takePhoto}</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
          {photoPath ? (
            <img
              src={`/api/media/${photoPath}`}
              alt="Uploaded soil photo"
              className="h-52 w-full rounded-2xl object-cover border border-[var(--border-subtle)]"
            />
          ) : (
            <button
              type="button"
              onClick={onUploadPhotoClick}
              className="surface-subtle flex h-44 w-full flex-col items-center justify-center gap-2 p-4 text-center text-[13px] hover:opacity-90 transition"
              style={{ color: "var(--text-muted)" }}
            >
              <Camera className="h-6 w-6" style={{ color: "var(--accent)" }} />
              <span>{dict.register.takePhoto}</span>
            </button>
          )}

          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13.5px]">
              <div className="space-y-1">
                <label className="text-[12.5px] font-medium" style={{ color: "var(--text-secondary)" }}>
                  {dict.snapshot.cueColour}
                </label>
                <select
                  value={cueColour}
                  onChange={(e) => setCueColour(e.target.value)}
                  data-testid="cue-colour-select"
                  className="input-minimal w-full h-11 px-3 text-[14px]"
                >
                  <option value="Dark brown">Dark brown</option>
                  <option value="Dark grey / black">Dark grey / black</option>
                  <option value="Reddish brown">Reddish brown</option>
                  <option value="Light brown / tan">Light brown / tan</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[12.5px] font-medium" style={{ color: "var(--text-secondary)" }}>
                  {dict.snapshot.cueConfidence}
                </label>
                <select
                  value={cueConfidence}
                  onChange={(e) => setCueConfidence(e.target.value as Confidence)}
                  data-testid="cue-confidence-select"
                  className="input-minimal w-full h-11 px-3 text-[14px]"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[12.5px] font-medium" style={{ color: "var(--text-secondary)" }}>
                  {dict.snapshot.cueSurface}
                </label>
                <select
                  value={cueSurface}
                  onChange={(e) => setCueSurface(e.target.value)}
                  className="input-minimal w-full h-11 px-3 text-[14px]"
                >
                  <option value="Crumbly / tilled">Crumbly / tilled</option>
                  <option value="Cracking when dry">Cracking when dry</option>
                  <option value="Crusted / compacted">Crusted / compacted</option>
                  <option value="Stony / coarse">Stony / coarse</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[12.5px] font-medium" style={{ color: "var(--text-secondary)" }}>
                  {dict.snapshot.cueErosion}
                </label>
                <select
                  value={cueErosion}
                  onChange={(e) => setCueErosion(e.target.value)}
                  className="input-minimal w-full h-11 px-3 text-[14px]"
                >
                  <option value="None visible">None visible</option>
                  <option value="Mild rill / sheet">Mild rill / sheet</option>
                  <option value="Visible gullies">Visible gullies</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                disabled={savingCues}
                onClick={() => void handleSaveCues()}
                data-testid="save-cues-btn"
                className="btn-outline min-h-[42px] px-5 text-[13.5px]"
              >
                {savingCues ? dict.app.loading : dict.snapshot.saveCues}
              </button>
              {cuesSaved && (
                <span className="text-[13px] font-medium" style={{ color: "var(--accent)" }}>
                  Saved
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Lab / Test-Strip Calibration */}
      <section data-testid="soil-calibration-card" className="surface-panel p-5 sm:p-6 space-y-4">
        <div className="space-y-0.5">
          <h3 className="inline-flex items-center gap-2 text-[17px] font-semibold" style={{ color: "var(--text-primary)" }}>
            <FlaskConical className="h-4.5 w-4.5" style={{ color: "var(--accent)" }} />
            {dict.learning.calibrationTitle}
          </h3>
        </div>

        <form onSubmit={handleAddCalibration} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={calSource}
              onChange={(e) => setCalSource(e.target.value as "lab" | "test_strip")}
              className="input-minimal h-11 px-3.5 text-[14px]"
            >
              <option value="lab">{dict.learning.sourceLab}</option>
              <option value="test_strip">{dict.learning.sourceStrip}</option>
            </select>
            <input
              type="number"
              step="0.01"
              min="3"
              max="10"
              value={calPh}
              onChange={(e) => setCalPh(e.target.value)}
              placeholder="pH (e.g. 6.5)"
              data-testid="cal-ph-input"
              className="input-minimal h-11 px-3.5 text-[14px] tabular-nums"
            />
            <input
              type="number"
              step="0.1"
              value={calOc}
              onChange={(e) => setCalOc(e.target.value)}
              placeholder="Organic Carbon (g/kg)"
              className="input-minimal h-11 px-3.5 text-[14px] tabular-nums"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={calNotes}
              onChange={(e) => setCalNotes(e.target.value)}
              placeholder="Notes (optional)"
              className="input-minimal flex-1 h-11 px-3.5 text-[14px]"
            />
            <button
              type="submit"
              disabled={savingCal}
              data-testid="cal-submit-btn"
              className="btn-primary min-h-[44px] px-6 text-[14px]"
            >
              {savingCal ? dict.app.loading : dict.learning.calibrationSubmit}
            </button>
          </div>
          {calError && <p className="text-[13px]" style={{ color: "var(--danger)" }}>{calError}</p>}
        </form>

        <div data-testid="calibration-list" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {calibrations.map((c) => (
            <div key={c.id} className="surface-subtle p-4 space-y-1.5">
              <div className="flex items-center justify-between text-[13.5px] font-semibold" style={{ color: "var(--text-primary)" }}>
                <span className="capitalize">{c.source_type.replace("_", " ")}</span>
                <span className="text-[12px] font-normal tabular-nums" style={{ color: "var(--text-muted)" }}>
                  {c.measured_at.slice(0, 10)}
                </span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[14px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                {c.ph !== null && (
                  <span>
                    pH <strong style={{ color: "var(--text-primary)" }}>{c.ph}</strong>
                    {c.comparison_deltas.ph?.delta !== null &&
                      c.comparison_deltas.ph?.delta !== undefined &&
                      ` (Δ ${c.comparison_deltas.ph.delta >= 0 ? "+" : ""}${c.comparison_deltas.ph.delta})`}
                  </span>
                )}
                {c.organic_carbon !== null && (
                  <span>
                    OC <strong style={{ color: "var(--text-primary)" }}>{c.organic_carbon} g/kg</strong>
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
