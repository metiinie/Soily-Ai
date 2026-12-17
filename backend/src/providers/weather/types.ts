import type { Confidence } from "../../types";

export interface WeatherForecastSummary {
  source: string;
  lat: number;
  lon: number;
  next_7d_rain_mm_range: [number, number];
  confidence: Confidence;
  advisory_note: string;
  fetched_at: string;
}

export interface WeatherProvider {
  readonly name: string;
  getForecast(lat: number, lon: number): Promise<WeatherForecastSummary>;
}
