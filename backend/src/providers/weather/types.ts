import type { Confidence } from "../../types";
import type { ProviderLicenceInfo } from "../cache";

export interface WeatherForecastSummary {
  source: string;
  licence: ProviderLicenceInfo;
  lat: number;
  lon: number;
  observed_date: string;
  past_7d_rain_mm: number;
  max_daily_rain_mm: number;
  dry_days_streak: number;
  next_7d_rain_mm_range: [number, number];
  confidence: Confidence;
  advisory_note: string;
  cached?: boolean;
  fetched_at: string;
}

export interface WeatherProvider {
  readonly name: string;
  readonly licence: ProviderLicenceInfo;
  getForecast(lat: number, lon: number, dateStr?: string): Promise<WeatherForecastSummary>;
}
