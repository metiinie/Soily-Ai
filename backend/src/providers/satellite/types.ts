import type { Confidence } from "../../types";
import type { ProviderLicenceInfo } from "../cache";

export interface SatelliteCueSummary {
  source: string;
  licence: ProviderLicenceInfo;
  lat: number;
  lon: number;
  observed_date: string;
  status: "ok" | "no_data";
  no_data_reason: "cloudy" | "missing" | null;
  cloud_cover_pct: number | null;
  ndvi_range: [number, number] | null;
  greenness_cue: "low" | "moderate" | "high" | "no_data";
  confidence: Confidence;
  cached?: boolean;
  observed_at: string;
}

export interface SatelliteProvider {
  readonly name: string;
  readonly licence: ProviderLicenceInfo;
  getVegetationCue(lat: number, lon: number, dateStr?: string): Promise<SatelliteCueSummary>;
}
