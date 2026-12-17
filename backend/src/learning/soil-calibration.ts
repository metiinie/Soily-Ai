import type { SoilCalibration, SoilCalibrationDelta, SoilSnapshot } from "../types";

export function buildSoilCalibrationRecord(params: {
  plotId: string;
  snapshot: SoilSnapshot | null;
  input: {
    source_type: "lab" | "test_strip";
    measured_at?: string;
    ph?: number | null;
    organic_carbon?: number | null;
    nitrogen?: number | null;
    phosphorus?: number | null;
    potassium?: number | null;
    texture?: string | null;
    notes?: string;
  };
}): Omit<SoilCalibration, "id" | "owner_id" | "created_at"> {
  const { plotId, snapshot, input } = params;
  const deltas: Record<string, SoilCalibrationDelta> = {};

  const compareProp = (key: "ph" | "organic_carbon" | "nitrogen" | "phosphorus" | "potassium") => {
    const measured = input[key];
    if (measured === undefined || measured === null) return;
    const snapProp = snapshot?.properties[key];
    const est = typeof snapProp?.value === "number" ? snapProp.value : null;
    deltas[key] = {
      measured,
      provider_estimate: est,
      delta: est !== null ? Math.round((measured - est) * 100) / 100 : null,
      provider_confidence: snapProp?.confidence ?? null,
    };
  };

  compareProp("ph");
  compareProp("organic_carbon");
  compareProp("nitrogen");
  compareProp("phosphorus");
  compareProp("potassium");

  return {
    plot_id: plotId,
    source_type: input.source_type,
    measured_at: input.measured_at || new Date().toISOString(),
    ph: input.ph ?? null,
    organic_carbon: input.organic_carbon ?? null,
    nitrogen: input.nitrogen ?? null,
    phosphorus: input.phosphorus ?? null,
    potassium: input.potassium ?? null,
    texture: input.texture ?? null,
    provider_snapshot_id: snapshot?.id ?? null,
    comparison_deltas: deltas,
    notes: input.notes || "",
  };
}
