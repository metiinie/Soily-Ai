import type { Confidence, SoilSnapshot } from "../../types";

export interface SoilSnapshotPayload {
  source: string;
  depth: string;
  properties: SoilSnapshot["properties"];
}

export interface SoilProvider {
  readonly name: string;
  getSoilSnapshot(lat: number, lon: number): Promise<SoilSnapshotPayload>;
}

/**
 * Derives confidence ('low' | 'medium' | 'high') from relative or absolute uncertainty.
 */
export function deriveConfidence(
  uncertainty: number | null | undefined,
  value: number | null | undefined,
  kind: "ph" | "percentage" | "concentration" = "concentration"
): Confidence {
  if (uncertainty === null || uncertainty === undefined || Number.isNaN(uncertainty)) {
    return "low";
  }

  if (kind === "ph") {
    if (uncertainty <= 0.35) return "high";
    if (uncertainty <= 0.75) return "medium";
    return "low";
  }

  if (kind === "percentage") {
    if (uncertainty <= 5) return "high";
    if (uncertainty <= 12) return "medium";
    return "low";
  }

  if (!value || value <= 0) {
    return uncertainty <= 2 ? "medium" : "low";
  }

  const relative = uncertainty / Math.abs(value);
  if (relative <= 0.15) return "high";
  if (relative <= 0.35) return "medium";
  return "low";
}

export function classifySoilTexture(clayPct: number, sandPct: number, siltPct: number): string {
  if (clayPct >= 40) return "Clay";
  if (clayPct >= 27 && sandPct >= 20 && sandPct <= 45) return "Clay Loam";
  if (sandPct >= 70) return "Sandy Loam";
  if (siltPct >= 50) return "Silt Loam";
  if (clayPct >= 20 && sandPct >= 45) return "Sandy Clay Loam";
  return "Loam";
}


