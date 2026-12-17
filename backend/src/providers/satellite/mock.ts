import type { SatelliteCueSummary, SatelliteProvider } from "./types";

export class MockSatelliteProvider implements SatelliteProvider {
  readonly name = "mock-satellite";

  async getVegetationCue(lat: number, lon: number): Promise<SatelliteCueSummary> {
    const seed = Math.abs(Math.cos(lat * 11.41 + lon * 5.79)) % 1;
    const minNdvi = Math.round((0.18 + seed * 0.45) * 100) / 100;
    const maxNdvi = Math.min(0.95, Math.round((minNdvi + 0.12) * 100) / 100);
    const greenness_cue = minNdvi < 0.3 ? "low" : minNdvi < 0.5 ? "moderate" : "high";
    return {
      source: "mock (demo satellite)",
      lat,
      lon,
      ndvi_range: [minNdvi, maxNdvi],
      greenness_cue,
      confidence: "low",
      observed_at: new Date().toISOString(),
    };
  }
}
