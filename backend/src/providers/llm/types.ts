import type { Language, Plot, SeasonPlan, SoilSnapshot } from "../../types";

export interface ExplainContext {
  plot: Plot;
  snapshot: SoilSnapshot | null;
  plan: SeasonPlan | null;
  language: Language;
  question: string;
}

export interface LlmProvider {
  readonly name: string;
  explainPlot(ctx: ExplainContext): Promise<string>;
}

const LANGUAGE_NAMES: Record<Language, string> = {
  en: "English",
  am: "Amharic (Ge'ez script)",
  om: "Afaan Oromo (Latin script)",
};

export function buildExplainSystemPrompt(language: Language): string {
  const langLabel = LANGUAGE_NAMES[language] || "English";
  return (
    `You explain a farmer's own plot data and season plan. ` +
    `Use ONLY the plot data, soil snapshot and plan provided as context. ` +
    `If the answer is not there, say you don't know and suggest asking a development agent. ` +
    `Never give fertilizer amounts that are not in the plan. ` +
    `Answer in ${langLabel}, in at most three short, simple sentences, and name the data you used with its confidence (for example: your soil pH is 5.2, low confidence).`
  );
}

export function serializeExplainContext(ctx: ExplainContext): string {
  const props = ctx.snapshot?.properties ?? {};
  const soilSummary = Object.entries(props)
    .filter(([, val]) => Boolean(val))
    .map(([key, val]) => `${key}: ${val!.value} ${val!.unit} (${val!.confidence} confidence)`)
    .join("; ");

  const cues = ctx.snapshot?.photo_cues
    ? `Indicative photo cues: colour=${ctx.snapshot.photo_cues.colour}, surface=${ctx.snapshot.photo_cues.surface_condition}, erosion=${ctx.snapshot.photo_cues.erosion_signs} (${ctx.snapshot.photo_cues.confidence} confidence)`
    : "No photo cues recorded.";

  const planSummary = ctx.plan
    ? `Season: ${ctx.plan.season} ${ctx.plan.year}; Top crop: ${ctx.plan.crop}; Validated: ${ctx.plan.validated}; Guidance: ${ctx.plan.recommendations
        .map((r) => `[${r.rule_id}] ${r.text} (Why: ${r.reason})`)
        .join(" | ")}`
    : "No season plan generated yet.";

  return [
    `Plot: ${ctx.plot.name}, Area: ${ctx.plot.area_ha} ha, Last crop: ${ctx.plot.last_crop || "unknown"}, Inputs used: ${ctx.plot.inputs_used || "none recorded"}, Problems: ${ctx.plot.problems || "none recorded"}.`,
    `Soil snapshot (${ctx.snapshot?.source || "none"}, ${ctx.snapshot?.depth || "0-20cm"}): ${soilSummary || "No soil snapshot yet."}`,
    cues,
    `Season plan: ${planSummary}`,
  ].join("\n");
}


