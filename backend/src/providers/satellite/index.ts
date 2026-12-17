import { MockSatelliteProvider } from "./mock";
import type { SatelliteProvider } from "./types";

export type { SatelliteCueSummary, SatelliteProvider } from "./types";

export function createSatelliteProvider(): SatelliteProvider {
  return new MockSatelliteProvider();
}
