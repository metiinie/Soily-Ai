import { withProviderResilience } from "../../monitoring/telemetry";
import { ProviderTtlCache } from "../cache";
import { MockSatelliteProvider } from "./mock";
import type { SatelliteCueSummary, SatelliteProvider } from "./types";

export type { SatelliteCueSummary, SatelliteProvider } from "./types";

const satelliteCache = new ProviderTtlCache<SatelliteCueSummary>(24 * 60 * 60 * 1000);

class CachedSatelliteProvider implements SatelliteProvider {
  readonly name: string;
  readonly licence;

  constructor(private readonly inner: SatelliteProvider) {
    this.name = inner.name;
    this.licence = inner.licence;
  }

  async getVegetationCue(
    lat: number,
    lon: number,
    dateStr = new Date().toISOString().slice(0, 10)
  ): Promise<SatelliteCueSummary> {
    const key = `${this.inner.name}:${lat.toFixed(3)},${lon.toFixed(3)}:${dateStr}`;
    const cached = satelliteCache.get(key);
    if (cached) return { ...cached, cached: true };
    const fresh = await withProviderResilience({
      category: "satellite",
      provider: this.inner.name,
      retries: 1,
      fn: () => this.inner.getVegetationCue(lat, lon, dateStr),
    });
    satelliteCache.set(key, fresh);
    return { ...fresh, cached: false };
  }
}

export function createSatelliteProvider(): SatelliteProvider {
  return new CachedSatelliteProvider(new MockSatelliteProvider());
}

export function clearSatelliteCacheForTest(): void {
  satelliteCache.clear();
}
