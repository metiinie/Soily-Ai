import type { ProviderLicenceInfo } from "../cache";
import type { SatelliteCueSummary, SatelliteProvider } from "./types";

export const MOCK_SATELLITE_LICENCE: ProviderLicenceInfo = {
  dataset: "Mock Sentinel-2 L2A NDVI (Demo)",
  licence: "Copernicus Sentinel-2 Open & Free (CC BY-SA 3.0 IGO)",
  attribution: "Contains modified Copernicus Sentinel data (mocked locally)",
  rate_limit_note: "Cached 24h per coordinate+date; cloud > 40% returns status='no_data' (never guessed).",
};

export class MockSatelliteProvider implements SatelliteProvider {
  readonly name = "mock-satellite";
  readonly licence = MOCK_SATELLITE_LICENCE;

  async getVegetationCue(
    lat: number,
    lon: number,
    dateStr = new Date().toISOString().slice(0, 10)
  ): Promise<SatelliteCueSummary> {
    const daySeed = dateStr.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const seed = Math.abs(Math.cos(lat * 11.41 + lon * 5.79 + daySeed * 0.23)) % 1;
    const cloudPct = Math.round(seed * 60);

    // Rule: missing or cloudy satellite data shows "no data", never a guess.
    if (cloudPct > 40) {
      return {
        source: "mock (Sentinel-2 demo)",
        licence: this.licence,
        lat,
        lon,
        observed_date: dateStr,
        status: "no_data",
        no_data_reason: "cloudy",
        cloud_cover_pct: cloudPct,
        ndvi_range: null,
        greenness_cue: "no_data",
        confidence: "low",
        observed_at: new Date().toISOString(),
      };
    }

    const minNdvi = Math.round((0.22 + seed * 0.45) * 100) / 100;
    const maxNdvi = Math.min(0.95, Math.round((minNdvi + 0.12) * 100) / 100);
    const greenness_cue = minNdvi < 0.32 ? "low" : minNdvi < 0.52 ? "moderate" : "high";
    return {
      source: "mock (Sentinel-2 demo)",
      licence: this.licence,
      lat,
      lon,
      observed_date: dateStr,
      status: "ok",
      no_data_reason: null,
      cloud_cover_pct: cloudPct,
      ndvi_range: [minNdvi, maxNdvi],
      greenness_cue,
      confidence: cloudPct < 15 ? "medium" : "low",
      observed_at: new Date().toISOString(),
    };
  }
}
