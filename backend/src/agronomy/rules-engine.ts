import fs from "fs";
import path from "path";
import type {
  CropId,
  Language,
  PlanRecommendation,
  Plot,
  RankedCropOption,
  Season,
  SoilSnapshot,
} from "../types";

interface RuleEntry {
  rule_id: string;
  status: string;
  condition: "always" | "low_oc" | "acidic_ph" | "same_last_crop" | "erosion_risk";
  threshold?: number;
  text: string;
  reason_template: string;
}

interface CropSpec {
  crop: CropId;
  status: string;
  display_names: Record<Language, string>;
  suitability: {
    ph_ideal_min: number;
    ph_ideal_max: number;
    ph_tolerable_min: number;
    ph_tolerable_max: number;
    preferred_textures: string[];
    oc_min_g_kg: number;
  };
  rules: RuleEntry[];
}

export interface AgronomyRulesFile {
  rules_version: string;
  validated: boolean;
  source_note?: string;
  crops: CropSpec[];
}

function resolveRulesPath(): string {
  const fromCwd = path.join(process.cwd(), "data", "agronomy_rules.json");
  if (fs.existsSync(fromCwd)) return fromCwd;
  return path.resolve(__dirname, "..", "..", "data", "agronomy_rules.json");
}

export function loadAgronomyRules(): AgronomyRulesFile {
  const raw = fs.readFileSync(resolveRulesPath(), "utf-8");
  return JSON.parse(raw) as AgronomyRulesFile;
}

export function getRulesMetadata(): {
  rules_version: string;
  validated: boolean;
  source_note: string;
} {
  const rules = loadAgronomyRules();
  return {
    rules_version: rules.rules_version,
    validated: Boolean(rules.validated),
    source_note: rules.source_note || "",
  };
}

function interpolate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key) =>
    vars[key] !== undefined ? String(vars[key]) : "unknown"
  );
}

export function generateSeasonPlan(params: {
  plot: Plot;
  snapshot: SoilSnapshot | null;
  season: Season;
  year: number;
  language?: Language;
}): {
  crop: CropId;
  ranked_options: RankedCropOption[];
  recommendations: PlanRecommendation[];
  rules_version: string;
  validated: boolean;
} {
  const rulesFile = loadAgronomyRules();
  const { plot, snapshot, season, language = "en" } = params;

  const phProp = snapshot?.properties.ph;
  const ocProp = snapshot?.properties.organic_carbon;
  const textureProp = snapshot?.properties.texture;

  const phVal = typeof phProp?.value === "number" ? phProp.value : null;
  const ocVal = typeof ocProp?.value === "number" ? ocProp.value : null;
  const textureVal = textureProp?.value ? String(textureProp.value) : "unknown";
  const lastCrop = (plot.last_crop || "").trim();
  const problemsLower = (plot.problems || "").toLowerCase();
  const cuesText = snapshot?.photo_cues
    ? `${snapshot.photo_cues.surface_condition}, ${snapshot.photo_cues.erosion_signs}`
    : "";
  const hasErosion =
    /erosion|crust|wash|crack/i.test(cuesText) || /erosion|crust|striga/i.test(problemsLower);

  const ranked: RankedCropOption[] = rulesFile.crops.map((spec) => {
    let score = 50;

    if (phVal !== null) {
      if (phVal >= spec.suitability.ph_ideal_min && phVal <= spec.suitability.ph_ideal_max) {
        score += 25;
      } else if (
        phVal >= spec.suitability.ph_tolerable_min &&
        phVal <= spec.suitability.ph_tolerable_max
      ) {
        score += 10;
      } else {
        score -= 15;
      }
    }

    if (ocVal !== null) {
      score += ocVal >= spec.suitability.oc_min_g_kg ? 15 : 0;
    }

    if (
      textureVal !== "unknown" &&
      spec.suitability.preferred_textures.some(
        (t) => t.toLowerCase() === textureVal.toLowerCase()
      )
    ) {
      score += 15;
    }

    const sameLastCrop =
      lastCrop.length > 0 && lastCrop.toLowerCase().includes(spec.crop.toLowerCase());
    if (sameLastCrop) {
      score -= 12;
    } else if (/chickpea|faba|bean|pea|lentil/i.test(lastCrop)) {
      score += 8;
    }

    if (season === "Belg" && (spec.crop === "maize" || spec.crop === "sorghum")) {
      score += 4;
    }
    if (season === "Meher" && (spec.crop === "tef" || spec.crop === "wheat")) {
      score += 4;
    }

    const vars: Record<string, string | number> = {
      crop: spec.display_names[language] || spec.display_names.en,
      area_ha: plot.area_ha,
      ph: phVal !== null ? phVal : "N/A",
      ph_conf: phProp?.confidence || "low",
      oc: ocVal !== null ? ocVal : "N/A",
      oc_conf: ocProp?.confidence || "low",
      texture: textureVal,
      texture_conf: textureProp?.confidence || "low",
      last_crop: lastCrop || "none recorded",
      cues_summary: cuesText || plot.problems || "surface signs",
    };

    const recs: PlanRecommendation[] = [];
    for (const r of spec.rules) {
      let matches = false;
      if (r.condition === "always") matches = true;
      else if (r.condition === "low_oc" && ocVal !== null && ocVal < (r.threshold ?? 15)) {
        matches = true;
      } else if (r.condition === "acidic_ph" && phVal !== null && phVal < (r.threshold ?? 5.5)) {
        matches = true;
      } else if (r.condition === "same_last_crop" && sameLastCrop) {
        matches = true;
      } else if (r.condition === "erosion_risk" && hasErosion) {
        matches = true;
      }

      if (matches) {
        recs.push({
          rule_id: r.rule_id,
          status: r.status,
          text: r.text,
          reason: interpolate(r.reason_template, {
            ...vars,
            threshold: r.threshold ?? "",
          }),
        });
      }
    }

    return {
      crop: spec.crop,
      display_name: spec.display_names[language] || spec.display_names.en,
      score,
      status: spec.status,
      recommendations: recs,
    };
  });

  ranked.sort((a, b) => b.score - a.score);
  const top = ranked[0];

  return {
    crop: top.crop,
    ranked_options: ranked,
    recommendations: top.recommendations,
    rules_version: rulesFile.rules_version,
    validated: Boolean(rulesFile.validated),
  };
}

