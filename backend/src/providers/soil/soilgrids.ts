import { classifySoilTexture, deriveConfidence, type SoilProvider, type SoilSnapshotPayload } from "./types";

const SOILGRIDS_BASE = "https://rest.isric.org/soilgrids/v2.0/properties/query";

interface SoilGridsDepth {
  label: string;
  values: {
    mean?: number | null;
    "Q0.05"?: number | null;
    "Q0.95"?: number | null;
  };
}

interface SoilGridsLayer {
  name: string;
  depths: SoilGridsDepth[];
}

interface SoilGridsResponse {
  properties?: {
    layers?: SoilGridsLayer[];
  };
}

function averageTop20(layer: SoilGridsLayer | undefined, divisor: number): {
  value: number;
  uncertainty: number | null;
} | null {
  if (!layer || !layer.depths || layer.depths.length === 0) return null;
  const targetDepths = layer.depths.filter(
    (d) => d.label === "0-5cm" || d.label === "5-15cm"
  );
  const chosen = targetDepths.length > 0 ? targetDepths : [layer.depths[0]];

  const means = chosen
    .map((d) => d.values?.mean)
    .filter((v): v is number => typeof v === "number");
  if (means.length === 0) return null;

  const avgMean = means.reduce((a, b) => a + b, 0) / means.length / divisor;

  const spreads = chosen
    .map((d) => {
      const q05 = d.values?.["Q0.05"];
      const q95 = d.values?.["Q0.95"];
      if (typeof q05 === "number" && typeof q95 === "number") {
        return (q95 - q05) / 2 / divisor;
      }
      return null;
    })
    .filter((v): v is number => v !== null);

  const avgUnc =
    spreads.length > 0
      ? Math.round((spreads.reduce((a, b) => a + b, 0) / spreads.length) * 100) / 100
      : null;

  return {
    value: Math.round(avgMean * 100) / 100,
    uncertainty: avgUnc,
  };
}

export class SoilGridsProvider implements SoilProvider {
  readonly name = "soilgrids";

  async getSoilSnapshot(lat: number, lon: number): Promise<SoilSnapshotPayload> {
    const params = new URLSearchParams();
    params.append("lat", String(lat));
    params.append("lon", String(lon));
    for (const p of ["phh2o", "soc", "clay", "sand", "silt", "nitrogen"]) {
      params.append("property", p);
    }
    params.append("depth", "0-5cm");
    params.append("depth", "5-15cm");
    params.append("value", "mean");
    params.append("value", "Q0.05");
    params.append("value", "Q0.95");

    const res = await fetch(`${SOILGRIDS_BASE}?${params.toString()}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      throw new Error(`ISRIC SoilGrids failed (${res.status})`);
    }

    const json = (await res.json()) as SoilGridsResponse;
    const layers = json.properties?.layers ?? [];
    const byName = new Map(layers.map((l) => [l.name, l]));

    const ph = averageTop20(byName.get("phh2o"), 10);
    const soc = averageTop20(byName.get("soc"), 10);
    const clay = averageTop20(byName.get("clay"), 10);
    const sand = averageTop20(byName.get("sand"), 10);
    const silt = averageTop20(byName.get("silt"), 10);
    const nitrogen = averageTop20(byName.get("nitrogen"), 100);

    if (!ph && !soc && !clay) {
      throw new Error("SoilGrids returned empty values for this coordinate");
    }

    const properties: SoilSnapshotPayload["properties"] = {};
    if (ph) {
      properties.ph = {
        value: ph.value,
        unit: "pH",
        uncertainty: ph.uncertainty,
        confidence: deriveConfidence(ph.uncertainty, ph.value, "ph"),
      };
    }
    if (soc) {
      properties.organic_carbon = {
        value: soc.value,
        unit: "g/kg",
        uncertainty: soc.uncertainty,
        confidence: deriveConfidence(soc.uncertainty, soc.value, "concentration"),
      };
    }
    if (clay) {
      properties.clay = {
        value: clay.value,
        unit: "%",
        uncertainty: clay.uncertainty,
        confidence: deriveConfidence(clay.uncertainty, clay.value, "percentage"),
      };
    }
    if (sand) {
      properties.sand = {
        value: sand.value,
        unit: "%",
        uncertainty: sand.uncertainty,
        confidence: deriveConfidence(sand.uncertainty, sand.value, "percentage"),
      };
    }
    if (silt) {
      properties.silt = {
        value: silt.value,
        unit: "%",
        uncertainty: silt.uncertainty,
        confidence: deriveConfidence(silt.uncertainty, silt.value, "percentage"),
      };
    }
    if (clay && sand && silt) {
      properties.texture = {
        value: classifySoilTexture(clay.value, sand.value, silt.value),
        unit: "USDA class",
        uncertainty: "derived",
        confidence: deriveConfidence(clay.uncertainty, clay.value, "percentage"),
      };
    }
    if (nitrogen) {
      properties.nitrogen = {
        value: nitrogen.value,
        unit: "g/kg",
        uncertainty: nitrogen.uncertainty,
        confidence: deriveConfidence(nitrogen.uncertainty, nitrogen.value, "concentration"),
      };
    }

    return {
      source: "ISRIC SoilGrids v2",
      depth: "0-20cm",
      properties,
    };
  }
}


