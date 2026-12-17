import { summarizePlotHarvests } from "../../analytics/harvest-analytics";
import { type ExplainContext, type LlmProvider } from "./types";

function isOutOfScopeQuestion(q: string): boolean {
  const lower = q.toLowerCase();
  return /(weather|rain|forecast|market price|loan|credit|how many kg|exact kg|dose|rate per hectare|pest spray)/.test(
    lower
  );
}

function isHarvestQuestion(q: string): boolean {
  return /(harvest|yield|quintal|profit|net|return|cost|history|ምርት|ኩንታል|ትርፍ|oomisha|kuntaala|bu'aa|seenaa)/i.test(
    q
  );
}

export class MockLlmProvider implements LlmProvider {
  readonly name = "mock-llm";

  async explainPlot(ctx: ExplainContext): Promise<string> {
    const { plot, snapshot, plan, language, question } = ctx;
    const harvestSummary =
      ctx.harvestSummary ?? summarizePlotHarvests(plot, ctx.harvests ?? []);
    const ph = snapshot?.properties.ph;
    const oc = snapshot?.properties.organic_carbon;
    const texture = snapshot?.properties.texture;

    if (ctx.alert) {
      const p = ctx.alert.payload || {};
      const dateStr = String(p.observed_date || ctx.alert.created_at.slice(0, 10));
      const stage = String(p.stage_label || p.crop_stage_id || "current stage");
      const ruleId = String(p.rule_id || ctx.alert.event_type);
      if (ctx.alert.event_type === "vegetation_drop") {
        const ndvi = Array.isArray(p.ndvi_range) ? p.ndvi_range.join("-") : "no data";
        const peer = p.peer_median_ndvi ?? "unknown";
        const conf = String(p.satellite_confidence || "low");
        if (language === "am") {
          return `ይህ ማስጠንቀቂያ (${ruleId}፣ ${dateStr}) የ${plot.name} NDVI (${ndvi}) ከተመሳሳይ ማሳዎች (${peer}) በታች ስለሆነ ነው (${conf} እምነት)። በ${stage} ደረጃ ማሳውን ይፈትሹ።`;
        }
        if (language === "om") {
          return `Akeekkachiisni kun (${ruleId}, ${dateStr}) NDVI ${plot.name} (${ndvi}) maasii wal fakkaatan (${peer}) gadi waan ta'eef (amanamummaa ${conf}). Sadarkaa ${stage} irratti maasii ilaali.`;
        }
        return `This alert (${ruleId} on ${dateStr}) triggered for ${plot.name} at ${stage} because satellite NDVI (${ndvi}, ${conf} confidence) dropped below similar plots (median ${peer}).`;
      }
      const rain = p.rain_7d_mm ?? "unknown";
      const norm = Array.isArray(p.normal_rain_7d_mm_range)
        ? p.normal_rain_7d_mm_range.join("-")
        : "unknown";
      const wConf = String(p.weather_confidence || "low");
      if (language === "am") {
        return `ይህ ማስጠንቀቂያ (${ruleId}፣ ${dateStr}) ${plot.name} በ${stage} ደረጃ ${rain} ሚሜ ዝናብ ስላገኘ ነው፤ መደበኛው ${norm} ሚሜ ነው (${wConf} እምነት)።`;
      }
      if (language === "om") {
        return `Akeekkachiisni kun (${ruleId}, ${dateStr}) ${plot.name} sadarkaa ${stage} irratti rooba ${rain} mm waan argateef (idileen ${norm} mm, amanamummaa ${wConf}).`;
      }
      return `This alert (${ruleId} on ${dateStr}) triggered for ${plot.name} at ${stage} because 7-day rainfall was ${rain} mm compared to normal ${norm} mm (${wConf} confidence).`;
    }

    if (isOutOfScopeQuestion(question)) {
      if (language === "am") {
        return "በተሰጠው የማሳ መረጃ ውስጥ ለዚህ ጥያቄ ትክክለኛ መልስ የለኝም። ትክክለኛ መጠንና ምክር ለማግኘት የልማት ሰራተኛዎን ይጠይቁ።";
      }
      if (language === "om") {
        return "Odeeffannoo maasii kanaa keessatti deebii gaaffii kanaa hin qabu. Gorsaa fi hanga sirrii argachuuf hojjetaa misoomaa gaafadhu.";
      }
      return "I don't know based on the plot data and plan provided here. Please ask a development agent for exact input amounts or forecasts.";
    }

    if (isHarvestQuestion(question) && harvestSummary.latest_harvest) {
      const h = harvestSummary.latest_harvest;
      if (language === "am") {
        return `ለ${plot.name} የቅርብ ጊዜ ምርት (${h.season} ${h.year} ${h.crop}) ${h.yield_quintal} ኩንታል (${h.yield_q_per_ha} ኩንታል/ሄክታር) እና የተጣራ ትርፍ ${h.net_return_etb} ብር ነበር። ይህ ታሪክ ለግምገማ ይረዳል፤ የሰብል ደንቦችን ግን በራሱ አይቀይርም።`;
      }
      if (language === "om") {
        return `Oomishni dhiyoo ${plot.name} (${h.season} ${h.year} ${h.crop}) kuntaala ${h.yield_quintal} (${h.yield_q_per_ha} q/ha) fi bu'aan qulqulluun qarshii ${h.net_return_etb} ture. Seenaan kun xiinxalaaf gargaara malee seera qonnaa ofumaan hin jijjiiru.`;
      }
      return `For ${plot.name}, the latest recorded harvest (${h.season} ${h.year} ${h.crop}) was ${h.yield_quintal} quintals (${h.yield_q_per_ha} q/ha) with ${h.net_return_etb} ETB net return across ${harvestSummary.record_count} recorded season(s). Harvest records inform plot analytics and feedback without automatically changing agronomic rules.`;
    }

    if (!snapshot && !plan) {
      if (language === "am") {
        return "ለዚህ ማሳ ገና የአፈር መረጃ ወይም የወቅት እቅድ የለም። እባክዎ መጀመሪያ የአፈር መረጃ ይውሰዱ ወይም የልማት ሰራተኛ ይጠይቁ።";
      }
      if (language === "om") {
        return "Maasii kanaaf odeeffannoon biyyoo fi karoorri waqtii hin jiru. Jalqaba haala biyyoo ilaali ykn hojjetaa misoomaa gaafadhu.";
      }
      return "I do not have a soil snapshot or season plan for this plot yet. Please load the soil snapshot first or ask a development agent.";
    }

    const phDesc = ph ? `pH ${ph.value} (${ph.confidence} confidence)` : "pH unknown";
    const ocDesc = oc ? `organic carbon ${oc.value} ${oc.unit} (${oc.confidence} confidence)` : "";
    const texDesc = texture ? `texture ${texture.value} (${texture.confidence} confidence)` : "";
    const topRec = plan?.recommendations?.[0];

    if (language === "am") {
      const cropText = plan ? `ለ${plot.name} ዋናው የ${plan.season} ምርጫ ${plan.crop} ነው` : `${plot.name} ተመዝግቧል`;
      const soilBit = ph ? `የአፈር ፒኤች ${ph.value} (${ph.confidence} እምነት) ነው።` : "";
      const ruleBit = topRec ? `ደንብ ${topRec.rule_id}፦ ${topRec.reason}` : "ለተጨማሪ ምክር የልማት ሰራተኛ ይጠይቁ።";
      return `${cropText}። ${soilBit} ${ruleBit}`.trim();
    }

    if (language === "om") {
      const cropText = plan ? `Maasii ${plot.name} irratti filannoon duraa ${plan.crop} dha` : `Maasiin ${plot.name} galmaa'eera`;
      const soilBit = ph ? `pH biyyoo ${ph.value} (amanamummaa ${ph.confidence}) dha.` : "";
      const ruleBit = topRec ? `Seera ${topRec.rule_id}: ${topRec.reason}` : "Gorsa dabalataaf hojjetaa misoomaa gaafadhu.";
      return `${cropText}. ${soilBit} ${ruleBit}`.trim();
    }

    const soilParts = [phDesc, ocDesc, texDesc].filter(Boolean).join(", ");
    if (plan && topRec) {
      return `For ${plot.name} (${plot.area_ha} ha), ${plan.crop} is ranked first under rule ${topRec.rule_id}. This uses your soil ${soilParts}. ${topRec.text}`;
    }
    return `Your plot ${plot.name} (${plot.area_ha} ha) shows soil ${soilParts}. Generate a season plan to see crop options or ask a development agent.`;
  }
}


