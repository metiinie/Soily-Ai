import type { WeatherForecastSummary, WeatherProvider } from "./types";

export class MockWeatherProvider implements WeatherProvider {
  readonly name = "mock-weather";

  async getForecast(lat: number, lon: number): Promise<WeatherForecastSummary> {
    const seed = Math.abs(Math.sin(lat * 7.13 + lon * 19.37)) % 1;
    const minMm = Math.round(seed * 18);
    const maxMm = minMm + 15;
    return {
      source: "mock (demo weather)",
      lat,
      lon,
      next_7d_rain_mm_range: [minMm, maxMm],
      confidence: "low",
      advisory_note: "Mock 7-day rainfall range for local testing only.",
      fetched_at: new Date().toISOString(),
    };
  }
}
