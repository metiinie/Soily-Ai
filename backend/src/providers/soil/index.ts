import { IsdaSoilProvider } from "./isdasoil";
import { MockSoilProvider } from "./mock";
import { SoilGridsProvider } from "./soilgrids";
import type { SoilProvider, SoilSnapshotPayload } from "./types";

export type { SoilProvider, SoilSnapshotPayload };

export function createSoilProvider(): SoilProvider {
  const mode = (process.env.SOIL_PROVIDER || "mock").toLowerCase();
  const fallback = (process.env.SOIL_FALLBACK || "soilgrids").toLowerCase();

  let primary: SoilProvider;
  if (mode === "isdasoil") {
    primary = new IsdaSoilProvider();
  } else if (mode === "soilgrids") {
    primary = new SoilGridsProvider();
  } else {
    return new MockSoilProvider();
  }

  if (fallback === "none" || fallback === mode) {
    return primary;
  }

  const secondary: SoilProvider =
    fallback === "mock" ? new MockSoilProvider() : new SoilGridsProvider();

  return {
    name: `${primary.name}->${secondary.name}`,
    async getSoilSnapshot(lat: number, lon: number): Promise<SoilSnapshotPayload> {
      try {
        return await primary.getSoilSnapshot(lat, lon);
      } catch (err) {
        console.warn(`[soil] primary provider ${primary.name} failed, trying ${secondary.name}:`, err);
        return secondary.getSoilSnapshot(lat, lon);
      }
    },
  };
}


