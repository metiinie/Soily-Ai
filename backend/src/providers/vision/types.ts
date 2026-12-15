import type { PhotoCues } from "../../types";

export interface VisionProvider {
  readonly name: string;
  analyzeSoilPhoto(imageBuffer: Buffer, mimeType: string): Promise<PhotoCues>;
}

/**
 * Ensures vision output never contains nutrient numbers (e.g. N/P/K mg/kg or pH),
 * only indicative surface cues.
 */
export function sanitizePhotoCues(raw: Partial<PhotoCues>): PhotoCues {
  const stripNumericNutrients = (s: string | undefined, fallback: string): string => {
    if (!s || !s.trim()) return fallback;
    if (/\b(ph|ppm|mg\/kg|g\/kg|nitrogen|phosphorus|potassium|npk)\b/i.test(s)) {
      return fallback;
    }
    return s.trim().slice(0, 80);
  };

  return {
    indicative: true,
    colour: stripNumericNutrients(raw.colour, "Dark brown"),
    surface_condition: stripNumericNutrients(raw.surface_condition, "Crumbly / tilled"),
    erosion_signs: stripNumericNutrients(raw.erosion_signs, "None visible"),
    confidence: raw.confidence === "high" || raw.confidence === "medium" ? raw.confidence : "low",
    notes: raw.notes ? stripNumericNutrients(raw.notes, "") : undefined,
  };
}


