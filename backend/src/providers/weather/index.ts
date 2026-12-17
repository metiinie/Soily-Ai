import { withProviderResilience } from "../../monitoring/telemetry";
import { ProviderTtlCache } from "../cache";
import { MockWeatherProvider } from "./mock";
import type { WeatherForecastSummary, WeatherProvider } from "./types";

export type { WeatherForecastSummary, WeatherProvider } from "./types";

const weatherCache = new ProviderTtlCache<WeatherForecastSummary>(6 * 60 * 60 * 1000);

class CachedWeatherProvider implements WeatherProvider {
  readonly name: string;
  readonly licence;

  constructor(private readonly inner: WeatherProvider) {
    this.name = inner.name;
    this.licence = inner.licence;
  }

  async getForecast(
    lat: number,
    lon: number,
    dateStr = new Date().toISOString().slice(0, 10)
  ): Promise<WeatherForecastSummary> {
    const key = `${this.inner.name}:${lat.toFixed(3)},${lon.toFixed(3)}:${dateStr}`;
    const cached = weatherCache.get(key);
    if (cached) return { ...cached, cached: true };
    const fresh = await withProviderResilience({
      category: "weather",
      provider: this.inner.name,
      retries: 1,
      fn: () => this.inner.getForecast(lat, lon, dateStr),
    });
    weatherCache.set(key, fresh);
    return { ...fresh, cached: false };
  }
}

export function createWeatherProvider(): WeatherProvider {
  return new CachedWeatherProvider(new MockWeatherProvider());
}

export function clearWeatherCacheForTest(): void {
  weatherCache.clear();
}
