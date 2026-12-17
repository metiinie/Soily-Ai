import type { ProviderLicenceInfo } from "../cache";
import type { WeatherForecastSummary, WeatherProvider } from "./types";

export const MOCK_WEATHER_LICENCE: ProviderLicenceInfo = {
  dataset: "Mock CHIRPS-style Rainfall (Demo)",
  licence: "Internal Mock / CC-BY-4.0 target when using CHIRPS or Open-Meteo",
  attribution: "CHIRPS (UCSB Climate Hazards Center, public domain / CC-BY-4.0) or Open-Meteo (CC-BY-4.0 non-commercial)",
  rate_limit_note: "Cached 6h per coordinate+date; real Open-Meteo free tier capped at 10,000 req/day.",
};

export class MockWeatherProvider implements WeatherProvider {
  readonly name = "mock-weather";
  readonly licence = MOCK_WEATHER_LICENCE;

  async getForecast(
    lat: number,
    lon: number,
    dateStr = new Date().toISOString().slice(0, 10)
  ): Promise<WeatherForecastSummary> {
    const daySeed = dateStr.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const seed = Math.abs(Math.sin(lat * 7.13 + lon * 19.37 + daySeed * 0.17)) % 1;
    const minMm = Math.round(seed * 18);
    const maxMm = minMm + 16;
    const past7d = Math.round((12 + seed * 42) * 10) / 10;
    const maxDaily = Math.round((past7d * 0.35) * 10) / 10;
    const dryStreak = past7d < 15 ? 4 : 1;

    return {
      source: "mock (CHIRPS-style demo)",
      licence: this.licence,
      lat,
      lon,
      observed_date: dateStr,
      past_7d_rain_mm: past7d,
      max_daily_rain_mm: maxDaily,
      dry_days_streak: dryStreak,
      next_7d_rain_mm_range: [minMm, maxMm],
      confidence: "low",
      advisory_note: "Mock rainfall indicators for Watch testing only.",
      fetched_at: new Date().toISOString(),
    };
  }
}
