"use client";

import { useState } from "react";
import { FlaskConical, RefreshCw } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { ConfidenceDot } from "@/components/ui/ConfidenceDot";
import { ListenButton } from "@/components/ui/ListenButton";
import type { Confidence, SoilCalibration, SoilSnapshot } from "@/lib/types";

interface ArtifactSoilTabProps {
  plotId: string;
  snapshot: SoilSnapshot | null;
  calibrations: SoilCalibration[];
  photoPath?: string | null;
  busy?: boolean;
  onRefreshSnapshot: () => Promise<void> | void;
  onSnapshotUpdated: (snap: SoilSnapshot) => void;
  onCalibrationAdded: (cal: SoilCalibration) => void;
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

const PROPERTY_LABELS: Record<string, string> = {
  ph: "pH",
  organic_carbon: "Organic Carbon",
  texture: "Texture",
  clay: "Clay",
  sand: "Sand",
  silt: "Silt",
  nitrogen: "Nitrogen",
  phosphorus: "Phosphorus",
  potassium: "Potassium",
};

export function ArtifactSoilTab({
  plotId,
  snapshot,
  calibrations,
  photoPath,
  busy = false,
  onRefreshSnapshot,
  onSnapshotUpdated,
  onCalibrationAdded,
}: ArtifactSoilTabProps) {
  const { dict } = useApp();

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

  const [calSource, setCalSource] = useState<"lab" | "test_strip">("lab");
  const [calPh, setCalPh] = useState("");
  const [calOc, setCalOc] = useState("");
  const [calNotes, setCalNotes] = useState("");
  const [savingCal, setSavingCal] = useState(false);
  const [calError, setCalError] = useState<string | null>(null);

  const handleSaveCues = async () => {
    setSavingCues(true);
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
      setCalError("Enter pH or organic carbon.");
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
    ? `Soil snapshot ${snapshot.depth} from ${snapshot.source}. ` +
      PROPERTY_ORDER.map((k) => {
        const v = snapshot.properties[k];
        return v ? `${PROPERTY_LABELS[k]} ${v.value} ${v.unit} (${v.confidence} confidence)` : "";
      })
        .filter(Boolean)
        .join(", ")
    : "";

  return (
    <div className="space-y-6">
      <section data-testid="soil-snapshot-card" className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-[15px] font-medium" style={{ color: "var(--text-primary)" }}>
              {dict.snapshot.title}
            </h3>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              {snapshot ? `${snapshot.source} · ${snapshot.depth}` : "Not fetched yet"}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {snapshot && <ListenButton compact text={snapshotListenText} />}
            <button
              type="button"
              disabled={busy}
              onClick={() => void onRefreshSnapshot()}
              className="btn-outline inline-flex h-8 items-center gap-1 px-3 text-[11px]"
            >
              <RefreshCw className={`h-3 w-3 ${busy ? "animate-spin" : ""}`} />
              <span>{snapshot ? "Refresh" : "Fetch"}</span>
            </button>
          </div>
        </div>

        {!snapshot ? (
          <div className="surface-subtle p-4 text-[12.5px]" style={{ color: "var(--text-secondary)" }}>
            No soil snapshot yet. Fetch top-20 cm soil data for this plot.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
            {PROPERTY_ORDER.map((key) => {
              const prop = snapshot.properties[key];
              if (!prop) return null;
              return (
                <div
                  key={key}
                  data-testid={`soil-prop-${key}`}
                  className="flex items-center justify-between gap-2 py-2.5 text-[13px]"
                >
                  <div className="min-w-0">
                    <span style={{ color: "var(--text-secondary)" }}>{PROPERTY_LABELS[key]}</span>
                    {prop.uncertainty !== null &&
                      prop.uncertainty !== undefined &&
                      prop.uncertainty !== "derived" && (
                        <span className="ml-1.5 text-[11px] tabular-nums" style={{ color: "var(--text-muted)" }}>
                          ±{prop.uncertainty}
                        </span>
                      )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-medium tabular-nums" style={{ color: "var(--text-primary)" }}>
                      {prop.value}{" "}
                      <span className="font-normal" style={{ color: "var(--text-muted)" }}>
                        {prop.unit}
                      </span>
                    </span>
                    <ConfidenceDot level={prop.confidence} compact />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section data-testid="photo-cues-card" className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h4 className="text-[13px] font-medium" style={{ color: "var(--text-primary)" }}>
              {dict.snapshot.cuesTitle}
            </h4>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              {dict.snapshot.indicativeBadge}
            </p>
          </div>
          {snapshot?.photo_cues && (
            <ConfidenceDot level={snapshot.photo_cues.confidence} testId="photo-cues-confidence" />
          )}
        </div>

        {photoPath && (
          <img
            src={`/api/media/${photoPath}`}
            alt="Uploaded soil"
            className="h-36 w-full rounded-xl object-cover border border-[var(--border-subtle)]"
          />
        )}

        <div className="grid grid-cols-2 gap-2 text-[12px]">
          <div>
            <label className="mb-1 block" style={{ color: "var(--text-secondary)" }}>Colour</label>
            <select
              value={cueColour}
              onChange={(e) => setCueColour(e.target.value)}
              data-testid="cue-colour-select"
              className="input-minimal w-full h-9 px-2.5 text-[12px]"
            >
              <option value="Dark brown">Dark brown</option>
              <option value="Dark grey / black">Dark grey / black</option>
              <option value="Reddish brown">Reddish brown</option>
              <option value="Light brown / tan">Light brown / tan</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block" style={{ color: "var(--text-secondary)" }}>Confidence</label>
            <select
              value={cueConfidence}
              onChange={(e) => setCueConfidence(e.target.value as Confidence)}
              data-testid="cue-confidence-select"
              className="input-minimal w-full h-9 px-2.5 text-[12px]"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block" style={{ color: "var(--text-secondary)" }}>Surface</label>
            <select
              value={cueSurface}
              onChange={(e) => setCueSurface(e.target.value)}
              className="input-minimal w-full h-9 px-2.5 text-[12px]"
            >
              <option value="Crumbly / tilled">Crumbly / tilled</option>
              <option value="Cracking when dry">Cracking when dry</option>
              <option value="Crusted / compacted">Crusted / compacted</option>
              <option value="Stony / coarse">Stony / coarse</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block" style={{ color: "var(--text-secondary)" }}>Erosion signs</label>
            <select
              value={cueErosion}
              onChange={(e) => setCueErosion(e.target.value)}
              className="input-minimal w-full h-9 px-2.5 text-[12px]"
            >
              <option value="None visible">None visible</option>
              <option value="Mild rill / sheet">Mild rill / sheet</option>
              <option value="Visible gullies">Visible gullies</option>
            </select>
          </div>
        </div>
        <button
          type="button"
          disabled={savingCues}
          onClick={() => void handleSaveCues()}
          data-testid="save-cues-btn"
          className="btn-outline h-8.5 px-3.5 text-[12px]"
        >
          {savingCues ? dict.app.loading : "Save visual cues"}
        </button>
      </section>

      <section
        data-testid="soil-calibration-card"
        className="space-y-3 border-t border-[var(--border-subtle)] pt-4"
      >
        <div className="flex items-center gap-1.5">
          <FlaskConical className="h-4 w-4" style={{ color: "var(--accent)" }} />
          <h4 className="text-[13px] font-medium" style={{ color: "var(--text-primary)" }}>
            {dict.learning.calibrationTitle}
          </h4>
        </div>

        <form onSubmit={handleAddCalibration} className="space-y-2.5 text-[12px]">
          <div className="grid grid-cols-3 gap-2">
            <select
              value={calSource}
              onChange={(e) => setCalSource(e.target.value as "lab" | "test_strip")}
              className="input-minimal h-9 px-2 text-[12px]"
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
              placeholder="pH (6.5)"
              data-testid="cal-ph-input"
              className="input-minimal h-9 px-2.5 text-[12px] tabular-nums"
            />
            <input
              type="number"
              step="0.1"
              value={calOc}
              onChange={(e) => setCalOc(e.target.value)}
              placeholder="OC g/kg"
              className="input-minimal h-9 px-2.5 text-[12px] tabular-nums"
            />
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={calNotes}
              onChange={(e) => setCalNotes(e.target.value)}
              placeholder="Notes (optional)"
              className="input-minimal flex-1 h-9 px-3 text-[12px]"
            />
            <button
              type="submit"
              disabled={savingCal}
              data-testid="cal-submit-btn"
              className="btn-primary h-9 px-4 text-[12px]"
            >
              {savingCal ? "..." : dict.app.save}
            </button>
          </div>
          {calError && (
            <p className="text-[11px]" style={{ color: "var(--danger)" }}>
              {calError}
            </p>
          )}
        </form>

        <div data-testid="calibration-list" className="space-y-1.5">
          {calibrations.map((c) => (
            <div key={c.id} className="surface-subtle px-3 py-2 text-[12px] space-y-1">
              <div className="flex items-center justify-between font-medium" style={{ color: "var(--text-primary)" }}>
                <span className="capitalize">{c.source_type.replace("_", " ")}</span>
                <span className="text-[11px] tabular-nums" style={{ color: "var(--text-muted)" }}>
                  {c.measured_at.slice(0, 10)}
                </span>
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                {c.ph !== null && (
                  <span>
                    pH: <strong style={{ color: "var(--text-primary)" }}>{c.ph}</strong>
                    {c.comparison_deltas.ph?.delta !== null &&
                      c.comparison_deltas.ph?.delta !== undefined &&
                      ` (Δ ${c.comparison_deltas.ph.delta >= 0 ? "+" : ""}${c.comparison_deltas.ph.delta})`}
                  </span>
                )}
                {c.organic_carbon !== null && (
                  <span>
                    OC: <strong style={{ color: "var(--text-primary)" }}>{c.organic_carbon} g/kg</strong>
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
