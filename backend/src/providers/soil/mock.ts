import { classifySoilTexture, deriveConfidence, type SoilProvider, type SoilSnapshotPayload } from "./types";

/**
 * Deterministic mock soil provider generating plausible Ethiopian highland/midland values
 * based on coordinate hash so different plots produce distinct, realistic test data.
 */
export class MockSoilProvider implements SoilProvider {
  readonly name = "mock-sample";

  async getSoilSnapshot(lat: number, lon: number): Promise<SoilSnapshotPayload> {
    const seed = Math.abs(Math.sin(lat * 12.9898 + lon * 78.233) * 43758.5453) % 1;

    const phVal = Math.round((5.1 + seed * 2.1) * 10) / 10;
    const phUnc = Math.round((0.25 + seed * 0.65) * 100) / 100;

    const ocVal = Math.round((11 + seed * 16) * 10) / 10;
    const ocUnc = Math.round((2.2 + seed * 4.5) * 10) / 10;

    const clayVal = Math.round(24 + seed * 26);
    const sandVal = Math.round(22 + (1 - seed) * 28);
    const siltVal = Math.max(5, 100 - clayVal - sandVal);

    const nVal = Math.round((1.1 + seed * 1.3) * 100) / 100;
    const pVal = Math.round((6.5 + seed * 14) * 10) / 10;
    const kVal = Math.round(140 + seed * 180);

    const textureName = classifySoilTexture(clayVal, sandVal, siltVal);

    return {
      source: "mock (demo data)",
      depth: "0-20cm",
      properties: {
        ph: {
          value: phVal,
          unit: "pH",
          uncertainty: phUnc,
          confidence: deriveConfidence(phUnc, phVal, "ph"),
        },
        organic_carbon: {
          value: ocVal,
          unit: "g/kg",
          uncertainty: ocUnc,
          confidence: deriveConfidence(ocUnc, ocVal, "concentration"),
        },
        clay: {
          value: clayVal,
          unit: "%",
          uncertainty: 6,
          confidence: deriveConfidence(6, clayVal, "percentage"),
        },
        sand: {
          value: sandVal,
          unit: "%",
          uncertainty: 6,
          confidence: deriveConfidence(6, sandVal, "percentage"),
        },
        silt: {
          value: siltVal,
          unit: "%",
          uncertainty: 7,
          confidence: deriveConfidence(7, siltVal, "percentage"),
        },
        texture: {
          value: textureName,
          unit: "USDA class",
          uncertainty: "derived from clay/sand/silt",
          confidence: "medium",
        },
        nitrogen: {
          value: nVal,
          unit: "g/kg",
          uncertainty: Math.round(nVal * 0.25 * 100) / 100,
          confidence: "medium",
        },
        phosphorus: {
          value: pVal,
          unit: "mg/kg",
          uncertainty: Math.round(pVal * 0.42 * 10) / 10,
          confidence: "low",
        },
        potassium: {
          value: kVal,
          unit: "mg/kg",
          uncertainty: Math.round(kVal * 0.28),
          confidence: "medium",
        },
      },
    };
  }
}


