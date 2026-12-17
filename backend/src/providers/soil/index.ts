import { withProviderResilience } from "../../monitoring/telemetry";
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
    primary = new MockSoilProvider();
    return {
      name: primary.name,
      getSoilSnapshot: (lat: number, lon: number) =>
        withProviderResilience({
          category: "soil",
          provider: primary.name,
          retries: 0,
          fn: () => primary.getSoilSnapshot(lat, lon),
        }),
    };
  }

  if (fallback === "none" || fallback === mode) {
    return {
      name: primary.name,
      getSoilSnapshot: (lat: number, lon: number) =>
        withProviderResilience({
          category: "soil",
          provider: primary.name,
          retries: 0,
          fn: () => primary.getSoilSnapshot(lat, lon),
        }),
    };
  }

  const secondary: SoilProvider =
    fallback === "mock" ? new MockSoilProvider() : new SoilGridsProvider();

  return {
    name: `${primary.name}->${secondary.name}`,
    async getSoilSnapshot(lat: number, lon: number): Promise<SoilSnapshotPayload> {
      return withProviderResilience({
        category: "soil",
        provider: primary.name,
        retries: 0,
        fn: () => primary.getSoilSnapshot(lat, lon),
        fallbackFn: async (err) => {
          console.warn(`[soil] primary provider ${primary.name} failed, trying ${secondary.name}:`, err);
          return withProviderResilience({
            category: "soil",
            provider: secondary.name,
            retries: 0,
            fn: () => secondary.getSoilSnapshot(lat, lon),
          });
        },
      });
    },
  };
}


