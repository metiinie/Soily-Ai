import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createSoilProvider } from "../../src/providers";
import { clearIsdaTokenCache, IsdaSoilProvider } from "../../src/providers/soil/isdasoil";
import { handleApiRequest } from "../../src/router";

describe("Snapshot feature (iSDAsoil GIS + SoilGrids fallback + Photo cues + Caching)", () => {
  const origEnv = { ...process.env };
  const origFetch = globalThis.fetch;
  let tmpDataDir = "";

  beforeAll(async () => {
    tmpDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-snap-test-"));
    origEnv.SOILY_DATA_DIR = tmpDataDir;
    process.env.SOILY_DATA_DIR = tmpDataDir;
  });

  afterAll(async () => {
    delete process.env.SOILY_DATA_DIR;
    if (tmpDataDir) await fs.rm(tmpDataDir, { recursive: true, force: true });
  });

  afterEach(() => {
    process.env = { ...origEnv };
    globalThis.fetch = origFetch;
    clearIsdaTokenCache();
    vi.restoreAllMocks();
  });

  it("queries iSDAsoil /login and /isdasoil/v2/soilproperty and derives confidence from uncertainty bounds", async () => {
    process.env.ISDA_USERNAME = "test@soily.org";
    process.env.ISDA_PASSWORD = "secret";

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/login")) {
        return new Response(JSON.stringify({ access_token: "jwt-123" }), { status: 200 });
      }
      if (url.includes("/isdasoil/v2/soilproperty")) {
        return new Response(
          JSON.stringify({
            property: {
              ph: [
                {
                  depth: { value: "0-20cm" },
                  value: { value: 6.2, unit: "pH" },
                  uncertainty: [{ lower_bound: 5.9, upper_bound: 6.5 }],
                },
              ],
              carbon_organic: [
                {
                  depth: { value: "0-20cm" },
                  value: { value: 14.5, unit: "g/kg" },
                  uncertainty: [{ lower_bound: 10.5, upper_bound: 18.5 }],
                },
              ],
              clay_content: [
                {
                  depth: { value: "0-20cm" },
                  value: { value: 36, unit: "%" },
                  uncertainty: [{ lower_bound: 32, upper_bound: 40 }],
                },
              ],
              sand_content: [
                {
                  depth: { value: "0-20cm" },
                  value: { value: 30, unit: "%" },
                  uncertainty: [{ lower_bound: 26, upper_bound: 34 }],
                },
              ],
              silt_content: [
                {
                  depth: { value: "0-20cm" },
                  value: { value: 34, unit: "%" },
                  uncertainty: [{ lower_bound: 29, upper_bound: 39 }],
                },
              ],
              phosphorus_extractable: [
                {
                  depth: { value: "0-20cm" },
                  value: { value: 9.5, unit: "mg/kg" },
                  uncertainty: [{ lower_bound: 4.5, upper_bound: 14.5 }],
                },
              ],
            },
          }),
          { status: 200 }
        );
      }
      return new Response("Not found", { status: 404 });
    });

    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const provider = new IsdaSoilProvider();
    const res = await provider.getSoilSnapshot(8.75, 38.9833);

    expect(res.source).toBe("iSDAsoil v2");
    expect(res.depth).toBe("0-20cm");
    expect(res.properties.ph?.value).toBe(6.2);
    expect(res.properties.ph?.uncertainty).toBe(0.3);
    expect(res.properties.ph?.confidence).toBe("high");
    expect(res.properties.organic_carbon?.confidence).toBe("medium");
    expect(res.properties.phosphorus?.value).toBe(9.5);
    expect(res.properties.phosphorus?.confidence).toBe("low");
    expect(res.properties.texture?.value).toBe("Clay Loam");
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("falls back to SoilGrids when iSDAsoil fails", async () => {
    process.env.SOIL_PROVIDER = "isdasoil";
    process.env.SOIL_FALLBACK = "soilgrids";
    process.env.ISDA_USERNAME = "test@soily.org";
    process.env.ISDA_PASSWORD = "secret";

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("api.isda-africa.com/login")) {
        return new Response("Server error", { status: 500 });
      }
      if (url.includes("rest.isric.org/soilgrids")) {
        return new Response(
          JSON.stringify({
            properties: {
              layers: [
                {
                  name: "phh2o",
                  depths: [{ label: "0-5cm", values: { mean: 64, "Q0.05": 58, "Q0.95": 70 } }],
                },
                {
                  name: "soc",
                  depths: [{ label: "0-5cm", values: { mean: 150, "Q0.05": 110, "Q0.95": 190 } }],
                },
                {
                  name: "clay",
                  depths: [{ label: "0-5cm", values: { mean: 350, "Q0.05": 280, "Q0.95": 420 } }],
                },
                {
                  name: "sand",
                  depths: [{ label: "0-5cm", values: { mean: 300, "Q0.05": 230, "Q0.95": 370 } }],
                },
                {
                  name: "silt",
                  depths: [{ label: "0-5cm", values: { mean: 350, "Q0.05": 280, "Q0.95": 420 } }],
                },
              ],
            },
          }),
          { status: 200 }
        );
      }
      return new Response("Not found", { status: 404 });
    }) as unknown as typeof fetch;

    const soil = createSoilProvider();
    const res = await soil.getSoilSnapshot(9.12, 37.05);
    expect(res.source).toBe("ISRIC SoilGrids v2");
    expect(res.properties.ph?.value).toBe(6.4);
    expect(res.properties.ph?.confidence).toBe("medium");
    expect(res.properties.texture?.value).toBe("Clay Loam");
  });

  it("caches soil snapshot per plot and updates indicative photo cues with confidence", async () => {
    const loginRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "farmer@soily.demo", password: "demo-password" }),
      })
    );
    const cookie = (loginRes.headers.get("set-cookie") || "").split(";")[0];

    const plotsRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/plots", { headers: { cookie } })
    );
    const { plots } = (await plotsRes.json()) as { plots: Array<{ id: string }> };
    const plotId = plots[0].id;

    // 1. Cached snapshot returns cached: true
    const snap1 = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plotId}/snapshot`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ force: false }),
      })
    );
    expect(snap1.status).toBe(200);
    const body1 = (await snap1.json()) as { cached: boolean; snapshot: { properties: { ph: { confidence: string } } } };
    expect(body1.cached).toBe(true);
    expect(["low", "medium", "high"]).toContain(body1.snapshot.properties.ph.confidence);

    // 2. PATCH photo cues updates colour, surface_condition, erosion_signs, confidence and strips nutrients
    const patchRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/plots/${plotId}/snapshot`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          indicative: true,
          colour: "Reddish brown",
          surface_condition: "Slightly crusted",
          erosion_signs: "Mild sheet wash",
          confidence: "medium",
        }),
      })
    );
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as {
      snapshot: { photo_cues: { indicative: boolean; confidence: string; colour: string } };
    };
    expect(patched.snapshot.photo_cues.indicative).toBe(true);
    expect(patched.snapshot.photo_cues.confidence).toBe("medium");
    expect(patched.snapshot.photo_cues.colour).toBe("Reddish brown");
  });
});
