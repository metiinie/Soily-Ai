import fs from "fs";
import path from "path";
import { z } from "zod";
import { resolveEffectiveLastCrop, sortHarvestsNewestFirst } from "../analytics/harvest-analytics";
import type {
  CropId,
  HarvestRecord,
  Language,
  PlanHistorySummary,
  PlanRecommendation,
  Plot,
  PreviousRuleOutcome,
  RankedCropOption,
  Season,
  SeasonPlan,
  SoilSnapshot,
} from "../types";

const PLACEHOLDER_RE = /\b(sample|tbd|todo|placeholder|unconfirmed|dummy)\b/i;

const FertilizerSpecSchema = z.object({
  product: z.string().min(1),
  rate_kg_per_ha: z.number().nonnegative(),
  unit: z.string().optional(),
  timing: z.string().min(1),
});

const RuleEntrySchema = z.object({
  rule_id: z.string().min(1),
  status: z.string().min(1),
  condition: z.enum([
    "always",
    "low_oc",
    "acidic_ph",
    "alkaline_ph",
    "low_nitrogen",
    "low_phosphorus",
    "same_last_crop",
    "erosion_risk",
    "waterlogging",
  ]),
  threshold: z.number().optional(),
  text: z.string().min(1),
  reason_template: z.string().min(1),
  fertilizer_package: z.array(FertilizerSpecSchema).optional(),
});

const CropSpecSchema = z.object({
  crop: z.enum(["wheat", "maize", "tef", "sorghum"]),
  status: z.string().min(1),
  display_names: z.object({
    en: z.string().min(1),
    am: z.string().min(1),
    om: z.string().min(1),
  }),
  suitability: z.object({
    ph_ideal_min: z.number(),
    ph_ideal_max: z.number(),
    ph_tolerable_min: z.number(),
    ph_tolerable_max: z.number(),
    preferred_textures: z.array(z.string()),
    oc_min_g_kg: z.number(),
  }),
  rules: z.array(RuleEntrySchema).min(1),
});

export const AgronomyRulesSchema = z
  .object({
    rules_version: z.string().min(1),
    validated: z.boolean(),
    source_system: z.string().default("SAMPLE"),
    source_note: z.string().optional(),
    geography: z.string().optional(),
    seasons: z.array(z.enum(["Meher", "Belg"])).optional(),
    approved_by: z.string().optional(),
    approval_date: z.string().optional(),
    expires_at: z.string().optional(),
    crops: z.array(CropSpecSchema).min(1),
  })
  .superRefine((data, ctx) => {
    const seenCrops = new Set<string>();
    const seenRuleIds = new Set<string>();

    if (data.validated && data.source_system.trim().toUpperCase() === "SAMPLE") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["source_system"],
        message: "Validated rules files cannot use source_system='SAMPLE'.",
      });
    }
    if (data.validated && /sample/i.test(data.rules_version)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rules_version"],
        message: "Validated rules files cannot contain 'sample' in rules_version.",
      });
    }
    if (data.validated && (!data.source_note || data.source_note.trim().length < 10 || PLACEHOLDER_RE.test(data.source_note))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["source_note"],
        message: "Validated rules files must include non-placeholder source_note metadata (reviewer/source/geography).",
      });
    }
    if (data.validated && (!data.geography || data.geography.trim().length < 3 || PLACEHOLDER_RE.test(data.geography))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["geography"],
        message: "Validated rules files must specify non-placeholder geography metadata.",
      });
    }
    if (data.validated && (!data.seasons || data.seasons.length < 1)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["seasons"],
        message: "Validated rules files must declare at least one supported season (Meher/Belg).",
      });
    }
    if (data.validated && (!data.approved_by || data.approved_by.trim().length < 3 || PLACEHOLDER_RE.test(data.approved_by))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["approved_by"],
        message: "Validated rules files must record a non-placeholder approved_by reviewer/institution.",
      });
    }

    const approvalMs = data.approval_date ? Date.parse(data.approval_date) : NaN;
    if (data.validated && (!data.approval_date || Number.isNaN(approvalMs))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["approval_date"],
        message: "Validated rules files must provide a valid ISO approval_date.",
      });
    }
    const expiresMs = data.expires_at ? Date.parse(data.expires_at) : NaN;
    if (data.validated && (!data.expires_at || Number.isNaN(expiresMs))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["expires_at"],
        message: "Validated rules files must provide a valid ISO expires_at date.",
      });
    } else if (data.validated && (expiresMs <= Date.now() || (!Number.isNaN(approvalMs) && expiresMs <= approvalMs))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["expires_at"],
        message: "Validated rules package has expired or expires before approval_date.",
      });
    }

    data.crops.forEach((c, cIdx) => {
      if (seenCrops.has(c.crop)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["crops", cIdx, "crop"],
          message: `Duplicate crop entry: ${c.crop}`,
        });
      }
      seenCrops.add(c.crop);

      const s = c.suitability;
      if (
        !(
          s.ph_tolerable_min >= 0 &&
          s.ph_tolerable_min <= s.ph_ideal_min &&
          s.ph_ideal_min <= s.ph_ideal_max &&
          s.ph_ideal_max <= s.ph_tolerable_max &&
          s.ph_tolerable_max <= 14
        )
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["crops", cIdx, "suitability"],
          message: `Invalid pH range order or bounds for crop ${c.crop}.`,
        });
      }
      if (s.oc_min_g_kg < 0 || s.oc_min_g_kg > 200 || s.preferred_textures.length < 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["crops", cIdx, "suitability"],
          message: `Invalid organic carbon threshold or empty preferred_textures for crop ${c.crop}.`,
        });
      }

      if (data.validated && (c.status.trim().toUpperCase() === "SAMPLE" || PLACEHOLDER_RE.test(c.status))) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["crops", cIdx, "status"],
          message: `Crop ${c.crop} still has status='SAMPLE' or placeholder while validated=true.`,
        });
      }

      c.rules.forEach((r, rIdx) => {
        if (seenRuleIds.has(r.rule_id)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["crops", cIdx, "rules", rIdx, "rule_id"],
            message: `Duplicate rule_id: ${r.rule_id}`,
          });
        }
        seenRuleIds.add(r.rule_id);

        if (data.validated && (r.status.trim().toUpperCase() === "SAMPLE" || PLACEHOLDER_RE.test(r.status))) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["crops", cIdx, "rules", rIdx, "status"],
            message: `Rule ${r.rule_id} still has status='SAMPLE' or placeholder while validated=true.`,
          });
        }
        if (data.validated && (PLACEHOLDER_RE.test(r.text) || PLACEHOLDER_RE.test(r.reason_template))) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["crops", cIdx, "rules", rIdx, "text"],
            message: `Rule ${r.rule_id} contains placeholder wording while validated=true.`,
          });
        }
        if (data.validated && r.fertilizer_package) {
          r.fertilizer_package.forEach((fp, fpIdx) => {
            if (fp.unit && fp.unit.trim().toLowerCase() !== "kg/ha") {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["crops", cIdx, "rules", rIdx, "fertilizer_package", fpIdx, "unit"],
                message: `Unsupported fertilizer unit '${fp.unit}'; expected 'kg/ha'.`,
              });
            }
            if (fp.rate_kg_per_ha <= 0 || fp.rate_kg_per_ha > 500) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["crops", cIdx, "rules", rIdx, "fertilizer_package", fpIdx, "rate_kg_per_ha"],
                message: `Fertilizer rate ${fp.rate_kg_per_ha} kg/ha out of safe bounds (0, 500].`,
              });
            }
            if (PLACEHOLDER_RE.test(fp.product) || PLACEHOLDER_RE.test(fp.timing)) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["crops", cIdx, "rules", rIdx, "fertilizer_package", fpIdx, "product"],
                message: `Fertilizer entry in ${r.rule_id} contains placeholder wording.`,
              });
            }
          });
        }
      });
    });
  });

export type AgronomyRulesFile = z.infer<typeof AgronomyRulesSchema>;

function resolveRulesPath(customPath?: string): string {
  if (customPath) return customPath;
  const envPath = process.env.SOILY_RULES_PATH || process.env.AGRONOMY_RULES_PATH;
  if (envPath && envPath.trim()) {
    const resolved = path.isAbsolute(envPath)
      ? envPath
      : path.resolve(process.cwd(), envPath.trim());
    if (!fs.existsSync(resolved)) {
      throw new Error(`Configured rules file not found at SOILY_RULES_PATH=${resolved}`);
    }
    return resolved;
  }
  const fromCwd = path.join(process.cwd(), "data", "agronomy_rules.json");
  if (fs.existsSync(fromCwd)) return fromCwd;
  return path.resolve(__dirname, "..", "..", "data", "agronomy_rules.json");
}

export function loadAgronomyRules(customPath?: string): AgronomyRulesFile {
  const filePath = resolveRulesPath(customPath);
  let raw: string;
  try {
    raw = fs.readFileSync(filePath, "utf-8");
  } catch (err) {
    throw new Error(
      `Failed to read agronomy rules file (${filePath}): ${err instanceof Error ? err.message : String(err)}`
    );
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (err) {
    throw new Error(
      `Invalid JSON in agronomy rules file (${filePath}): ${err instanceof Error ? err.message : String(err)}`
    );
  }
  const parsed = AgronomyRulesSchema.safeParse(json);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid agronomy rules schema (${filePath}): ${issues}`);
  }
  return parsed.data;
}

export function assertValidAgronomyRules(customPath?: string): AgronomyRulesFile {
  return loadAgronomyRules(customPath);
}

export function getRulesMetadata(customPath?: string): {
  rules_version: string;
  validated: boolean;
  source_system: string;
  source_note: string;
} {
  const rules = loadAgronomyRules(customPath);
  return {
    rules_version: rules.rules_version,
    validated: Boolean(rules.validated),
    source_system: rules.source_system || (rules.validated ? "VALIDATED" : "SAMPLE"),
    source_note: rules.source_note || "",
  };
}

function interpolate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key) =>
    vars[key] !== undefined ? String(vars[key]) : "unknown"
  );
}

function buildOutcomeFromHarvest(plot: Plot, harvest: HarvestRecord): PreviousRuleOutcome {
  const area = plot.area_ha > 0 ? plot.area_ha : 0.25;
  const yieldPerHa = Math.round((harvest.yield_quintal / area) * 100) / 100;
  const revenue = Math.round(harvest.yield_quintal * harvest.price_etb_per_quintal);
  const netReturn = Math.round(revenue - harvest.total_cost_etb);
  return {
    season: harvest.season,
    year: harvest.year,
    crop: harvest.crop,
    yield_quintal: harvest.yield_quintal,
    yield_q_per_ha: yieldPerHa,
    net_return_etb: netReturn,
    summary: `${harvest.year} ${harvest.season} (${harvest.crop}): ${harvest.yield_quintal} q (${yieldPerHa} q/ha), net ${netReturn >= 0 ? "+" : ""}${netReturn} ETB`,
  };
}

export function generateSeasonPlan(params: {
  plot: Plot;
  snapshot: SoilSnapshot | null;
  season: Season;
  year: number;
  language?: Language;
  harvests?: HarvestRecord[];
  pastPlans?: SeasonPlan[];
  rulesPath?: string;
}): {
  crop: CropId;
  ranked_options: RankedCropOption[];
  recommendations: PlanRecommendation[];
  rules_version: string;
  source_system: string;
  validated: boolean;
  history_summary: PlanHistorySummary;
} {
  const rulesFile = loadAgronomyRules(params.rulesPath);
  const { plot, snapshot, season, language = "en", harvests = [], pastPlans = [] } = params;

  const sortedHarvests = sortHarvestsNewestFirst(harvests);
  const last_season_outcome =
    sortedHarvests.length > 0 ? buildOutcomeFromHarvest(plot, sortedHarvests[0]) : null;

  const pastRuleOutcomeMap = new Map<string, PreviousRuleOutcome>();
  const sortedPastPlans = [...pastPlans].sort((a, b) =>
    a.year !== b.year ? b.year - a.year : a.created_at < b.created_at ? 1 : -1
  );
  for (const pastPlan of sortedPastPlans) {
    const matchingHarvest = sortedHarvests.find(
      (h) => h.season === pastPlan.season && h.year === pastPlan.year
    );
    if (!matchingHarvest) continue;
    const outcome = buildOutcomeFromHarvest(plot, matchingHarvest);
    for (const prevRec of pastPlan.recommendations || []) {
      if (!pastRuleOutcomeMap.has(prevRec.rule_id)) {
        pastRuleOutcomeMap.set(prevRec.rule_id, outcome);
      }
    }
  }

  const phProp = snapshot?.properties.ph;
  const ocProp = snapshot?.properties.organic_carbon;
  const textureProp = snapshot?.properties.texture;
  const nProp = snapshot?.properties.nitrogen;
  const pProp = snapshot?.properties.phosphorus;

  const phVal = typeof phProp?.value === "number" ? phProp.value : null;
  const ocVal = typeof ocProp?.value === "number" ? ocProp.value : null;
  const nVal = typeof nProp?.value === "number" ? nProp.value : null;
  const pVal = typeof pProp?.value === "number" ? pProp.value : null;
  const textureVal = textureProp?.value ? String(textureProp.value) : "unknown";
  // Plot-first memory: use latest recorded harvest crop when available, falling back to registration last_crop.
  // Agronomic rules & thresholds themselves remain strictly data-driven and never auto-modified by harvest yields.
  const lastCrop = resolveEffectiveLastCrop(plot, harvests);
  const problemsLower = (plot.problems || "").toLowerCase();
  const cuesText = snapshot?.photo_cues
    ? `${snapshot.photo_cues.surface_condition}, ${snapshot.photo_cues.erosion_signs}`
    : "";
  const hasErosion =
    /erosion|crust|wash|crack/i.test(cuesText) || /erosion|crust|striga/i.test(problemsLower);
  const hasWaterlogging =
    /waterlog|drainage|standing water/i.test(problemsLower) ||
    textureVal.toLowerCase() === "clay";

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
      crop: (spec.display_names as Record<string, string>)[language] || spec.display_names.en,
      area_ha: plot.area_ha,
      ph: phVal !== null ? phVal : "unavailable",
      ph_conf: phProp?.confidence || "low",
      oc: ocVal !== null ? ocVal : "unavailable",
      oc_conf: ocProp?.confidence || "low",
      n: nVal !== null ? nVal : "unavailable",
      n_conf: nProp?.confidence || "low",
      p: pVal !== null ? pVal : "unavailable",
      p_conf: pProp?.confidence || "low",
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
      } else if (r.condition === "alkaline_ph" && phVal !== null && phVal > (r.threshold ?? 7.8)) {
        matches = true;
      } else if (r.condition === "low_nitrogen" && nVal !== null && nVal < (r.threshold ?? 1.5)) {
        matches = true;
      } else if (
        r.condition === "low_phosphorus" &&
        pVal !== null &&
        pVal < (r.threshold ?? 15)
      ) {
        matches = true;
      } else if (r.condition === "same_last_crop" && sameLastCrop) {
        matches = true;
      } else if (r.condition === "erosion_risk" && hasErosion) {
        matches = true;
      } else if (r.condition === "waterlogging" && hasWaterlogging) {
        matches = true;
      }

      if (matches) {
        const fertilizer_package = r.fertilizer_package?.map((item) => ({
          product: item.product,
          rate_kg_per_ha: item.rate_kg_per_ha,
          plot_total_kg: Math.round(item.rate_kg_per_ha * plot.area_ha * 10) / 10,
          timing: item.timing,
        }));

        const previous_outcome = pastRuleOutcomeMap.get(r.rule_id) ?? null;

        recs.push({
          rule_id: r.rule_id,
          status: r.status,
          text: r.text,
          reason: interpolate(r.reason_template, {
            ...vars,
            threshold: r.threshold ?? "",
          }),
          ...(fertilizer_package && fertilizer_package.length > 0 ? { fertilizer_package } : {}),
          ...(previous_outcome ? { previous_outcome } : {}),
        });
      }
    }

    return {
      crop: spec.crop,
      display_name:
        (spec.display_names as Record<string, string>)[language] || spec.display_names.en,
      score,
      status: spec.status,
      recommendations: recs,
    };
  });

  ranked.sort((a, b) => b.score - a.score);
  const top = ranked[0];
  const tried_rules_count = top.recommendations.filter((r) => Boolean(r.previous_outcome)).length;

  return {
    crop: top.crop,
    ranked_options: ranked,
    recommendations: top.recommendations,
    rules_version: rulesFile.rules_version,
    source_system: rulesFile.source_system || (rulesFile.validated ? "VALIDATED" : "SAMPLE"),
    validated: Boolean(rulesFile.validated),
    history_summary: {
      last_season_outcome,
      tried_rules_count,
    },
  };
}
