import { classifySoilTexture, deriveConfidence, type SoilProvider, type SoilSnapshotPayload } from "./types";

const ISDA_BASE = "https://api.isda-africa.com";

let cachedToken: { token: string; expiresAt: number } | null = null;

export function clearIsdaTokenCache(): void {
  cachedToken = null;
}

interface IsdaValueEntry {
  value?: { value?: number; unit?: string };
  uncertainty?: Array<{ lower_bound?: number; upper_bound?: number; confidence_interval?: string }>;
  depth?: { value?: string };
}

interface IsdaResponse {
  property?: Record<string, IsdaValueEntry[]>;
}

async function getIsdaToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.token;
  }

  const username = process.env.ISDA_USERNAME;
  const password = process.env.ISDA_PASSWORD;
  if (!username || !password) {
    throw new Error("ISDA_USERNAME and ISDA_PASSWORD are required for iSDAsoil provider");
  }

  const body = new URLSearchParams({ username, password });
  const res = await fetch(`${ISDA_BASE}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    signal: AbortSignal.timeout(12_000),
  });

  if (!res.ok) {
    throw new Error(`iSDAsoil auth failed (${res.status})`);
  }

  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error("iSDAsoil login response missing access_token");
  }

  cachedToken = {
    token: data.access_token,
    expiresAt: Date.now() + 50 * 60_000,
  };
  return cachedToken.token;
}

function extractEntry(entries?: IsdaValueEntry[]): {
  value: number;
  unit: string;
  uncertainty: number | null;
} | null {
  if (!entries || entries.length === 0) return null;
  const first =
    entries.find((e) => e.depth?.value?.includes("0-20")) ?? entries[0];
  const val = first.value?.value;
  if (typeof val !== "number" || Number.isNaN(val)) return null;

  const unc = first.uncertainty?.[0];
  let spread: number | null = null;
  if (typeof unc?.lower_bound === "number" && typeof unc?.upper_bound === "number") {
    spread = Math.round(((unc.upper_bound - unc.lower_bound) / 2) * 100) / 100;
  }

  return {
    value: Math.round(val * 100) / 100,
    unit: first.value?.unit ?? "",
    uncertainty: spread,
  };
}

export class IsdaSoilProvider implements SoilProvider {
  readonly name = "isdasoil";

  async getAvailableLayers(): Promise<unknown> {
    const token = await getIsdaToken();
    const res = await fetch(`${ISDA_BASE}/isdasoil/v2/layers`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) {
      throw new Error(`iSDAsoil layers failed (${res.status})`);
    }
    return res.json();
  }

  async getSoilSnapshot(lat: number, lon: number): Promise<SoilSnapshotPayload> {
    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lon),
      depth: "0-20cm",
    });

    let token = await getIsdaToken();
    let res = await fetch(`${ISDA_BASE}/isdasoil/v2/soilproperty?${params.toString()}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(15_000),
    });

    if (res.status === 401) {
      token = await getIsdaToken(true);
      res = await fetch(`${ISDA_BASE}/isdasoil/v2/soilproperty?${params.toString()}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(15_000),
      });
    }

    if (!res.ok) {
      throw new Error(`iSDAsoil request failed (${res.status})`);
    }

    const json = (await res.json()) as IsdaResponse;
    const prop = json.property ?? {};

    const ph = extractEntry(prop.ph);
    const oc = extractEntry(prop.carbon_organic);
    const clay = extractEntry(prop.clay_content);
    const sand = extractEntry(prop.sand_content);
    const silt = extractEntry(prop.silt_content);
    const nitrogen = extractEntry(prop.nitrogen_total);
    const phosphorus = extractEntry(prop.phosphorus_extractable ?? prop.phosphorous_extractable);
    const potassium = extractEntry(prop.potassium_extractable);

    if (!ph && !oc && !clay) {
      throw new Error("iSDAsoil returned no soil data for this coordinate");
    }

    const properties: SoilSnapshotPayload["properties"] = {};

    if (ph) {
      properties.ph = {
        value: ph.value,
        unit: ph.unit || "pH",
        uncertainty: ph.uncertainty,
        confidence: deriveConfidence(ph.uncertainty, ph.value, "ph"),
      };
    }
    if (oc) {
      properties.organic_carbon = {
        value: oc.value,
        unit: oc.unit || "g/kg",
        uncertainty: oc.uncertainty,
        confidence: deriveConfidence(oc.uncertainty, oc.value, "concentration"),
      };
    }
    if (clay) {
      properties.clay = {
        value: clay.value,
        unit: clay.unit || "%",
        uncertainty: clay.uncertainty,
        confidence: deriveConfidence(clay.uncertainty, clay.value, "percentage"),
      };
    }
    if (sand) {
      properties.sand = {
        value: sand.value,
        unit: sand.unit || "%",
        uncertainty: sand.uncertainty,
        confidence: deriveConfidence(sand.uncertainty, sand.value, "percentage"),
      };
    }
    if (silt) {
      properties.silt = {
        value: silt.value,
        unit: silt.unit || "%",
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
        unit: nitrogen.unit || "g/kg",
        uncertainty: nitrogen.uncertainty,
        confidence: deriveConfidence(nitrogen.uncertainty, nitrogen.value, "concentration"),
      };
    }
    if (phosphorus) {
      properties.phosphorus = {
        value: phosphorus.value,
        unit: phosphorus.unit || "mg/kg",
        uncertainty: phosphorus.uncertainty,
        confidence: deriveConfidence(phosphorus.uncertainty, phosphorus.value, "concentration"),
      };
    }
    if (potassium) {
      properties.potassium = {
        value: potassium.value,
        unit: potassium.unit || "mg/kg",
        uncertainty: potassium.uncertainty,
        confidence: deriveConfidence(potassium.uncertainty, potassium.value, "concentration"),
      };
    }

    return {
      source: "iSDAsoil v2",
      depth: "0-20cm",
      properties,
    };
  }
}
