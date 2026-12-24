import { summarizePlotHarvests } from "../../analytics/harvest-analytics";
import type {
  HarvestRecord,
  Language,
  Plot,
  PlotEvent,
  PlotHarvestSummary,
  SeasonPlan,
  SoilSnapshot,
} from "../../types";

export interface ExplainContext {
  plot: Plot;
  snapshot: SoilSnapshot | null;
  plan: SeasonPlan | null;
  harvests?: HarvestRecord[];
  harvestSummary?: PlotHarvestSummary;
  alert?: PlotEvent | null;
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
    `You are Soilly, a plot-level agricultural decision-support agent for smallholder farmers. ` +
    `Use ONLY the plot data, soil snapshot and plan provided as context. ` +
    `You may also cite recorded harvest history provided in context. ` +
    `If the answer is not there, say you don't know and suggest asking a development agent. ` +
    `Never give fertilizer amounts that are not in the plan. ` +
    `Never invent agronomy or alter agronomic rules from individual harvests. ` +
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
    ? `Season: ${ctx.plan.season} ${ctx.plan.year}; Top crop: ${ctx.plan.crop}; Source: ${ctx.plan.source_system || "SAMPLE"} (${ctx.plan.rules_version}); Validated: ${ctx.plan.validated}${!ctx.plan.validated ? " [DEMO GUIDANCE, NOT VALIDATED]" : ""}; Guidance: ${ctx.plan.recommendations
        .map((r) => {
          const fert = r.fertilizer_package?.length
            ? ` [Package: ${r.fertilizer_package.map((f) => `${f.product} ${f.rate_kg_per_ha} kg/ha (${f.plot_total_kg} kg for plot) ${f.timing}`).join(", ")}]`
            : "";
          return `[${r.rule_id}] ${r.text}${fert} (Why: ${r.reason})`;
        })
        .join(" | ")}`
    : "No season plan generated yet.";

  const summary =
    ctx.harvestSummary ??
    summarizePlotHarvests(ctx.plot, ctx.harvests ?? []);
  const harvestHistory =
    summary.record_count > 0 && summary.latest_harvest
      ? `Harvest history (${summary.record_count} season(s)): latest=${summary.latest_harvest.season} ${summary.latest_harvest.year} ${summary.latest_harvest.crop}, yield=${summary.latest_harvest.yield_quintal} q (${summary.latest_harvest.yield_q_per_ha} q/ha), net=${summary.latest_harvest.net_return_etb} ETB; average yield=${summary.averages.avg_yield_q_per_ha} q/ha. (${summary.analytics_only_note})`
      : "No harvest records yet.";

  const alertSummary = ctx.alert
    ? `Focused Watch Alert (${ctx.alert.event_type}): ${ctx.alert.title} — ${ctx.alert.message}. Alert data: ${JSON.stringify(ctx.alert.payload)}`
    : "No specific alert selected.";

  return [
    `Plot: ${ctx.plot.name}, Area: ${ctx.plot.area_ha} ha, Last crop: ${ctx.plot.last_crop || "unknown"}, Inputs used: ${ctx.plot.inputs_used || "none recorded"}, Problems: ${ctx.plot.problems || "none recorded"}.`,
    `Soil snapshot (${ctx.snapshot?.source || "none"}, ${ctx.snapshot?.depth || "0-20cm"}): ${soilSummary || "No soil snapshot yet."}`,
    cues,
    `Season plan: ${planSummary}`,
    harvestHistory,
    alertSummary,
  ].join("\n");
}


