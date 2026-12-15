import { type ExplainContext, type LlmProvider } from "./types";

function isOutOfScopeQuestion(q: string): boolean {
  const lower = q.toLowerCase();
  return /(weather|rain|forecast|market price|loan|credit|how many kg|exact kg|dose|rate per hectare|pest spray)/.test(
    lower
  );
}

export class MockLlmProvider implements LlmProvider {
  readonly name = "mock-llm";

  async explainPlot(ctx: ExplainContext): Promise<string> {
    const { plot, snapshot, plan, language, question } = ctx;
    const ph = snapshot?.properties.ph;
    const oc = snapshot?.properties.organic_carbon;
    const texture = snapshot?.properties.texture;

    if (!snapshot && !plan) {
      if (language === "am") {
        return "ለዚህ ማሳ ገና የአፈር መረጃ ወይም የወቅት እቅድ የለም። እባክዎ መጀመሪያ የአፈር መረጃ ይውሰዱ ወይም የልማት ሰራተኛ ይጠይቁ።";
      }
      if (language === "om") {
        return "Maasii kanaaf odeeffannoon biyyoo fi karoorri waqtii hin jiru. Jalqaba haala biyyoo ilaali ykn hojjetaa misoomaa gaafadhu.";
      }
      return "I do not have a soil snapshot or season plan for this plot yet. Please load the soil snapshot first or ask a development agent.";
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


