import type { Confidence } from "../../types";

export interface SatelliteCueSummary {
  source: string;
  lat: number;
  lon: number;
  ndvi_range: [number, number];
  greenness_cue: "low" | "moderate" | "high";
  confidence: Confidence;
  observed_at: string;
}

export interface SatelliteProvider {
  readonly name: string;
  getVegetationCue(lat: number, lon: number): Promise<SatelliteCueSummary>;
}
