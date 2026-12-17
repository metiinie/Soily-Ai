import { summarizePlotHarvests } from "../analytics/harvest-analytics";
import type { DataRepository } from "../data/repository";
import { checkAndConsumeQuota } from "../limits/usage-caps";
import { createLlmProvider, createSpeechProvider } from "../providers";
import type {
  ChannelKind,
  ChannelLink,
  ChannelSession,
  HarvestRecord,
  Language,
  Plot,
  PlotEvent,
} from "../types";
import { createChannelAdapter, limitToTwoSentences } from "./index";

const PROMPTS: Record<
  Language,
  {
    optedIn: (plot: string) => string;
    optedOut: string;
    askYield: (plot: string) => string;
    confirmYield: (n: number) => string;
    askCost: string;
    confirmCost: (n: number) => string;
    askPrice: string;
    confirmPrice: (n: number) => string;
    harvestSaved: (plot: string, y: number, c: number, p: number) => string;
    needNumber: string;
    capExceeded: string;
  }
> = {
  en: {
    optedIn: (plot) =>
      `You are opted in to Soilly alerts for ${plot}. Reply WHY to ask a question, HARVEST to record harvest, or STOP to opt out.`,
    optedOut:
      "You have opted out of Soilly messages. Reply START anytime if you want to receive alerts again.",
    askYield: (plot) =>
      `How many quintals did you harvest on ${plot}? Reply with a number.`,
    confirmYield: (n) =>
      `I heard ${n} quintals. Reply YES to confirm, or send the number again.`,
    askCost: "How many ETB did you spend in total on inputs and labour? Reply with a number.",
    confirmCost: (n) =>
      `I heard ${n} ETB total cost. Reply YES to confirm, or send the number again.`,
    askPrice: "What was the selling price per quintal in ETB? Reply with a number.",
    confirmPrice: (n) =>
      `I heard ${n} ETB per quintal. Reply YES to confirm, or send the number again.`,
    harvestSaved: (plot, y, c, p) =>
      `Harvest saved for ${plot}: ${y} quintals, cost ${c} ETB, price ${p} ETB/q.`,
    needNumber: "Please say or send a number (for example 12).",
    capExceeded: "Daily channel limit reached. Please try again tomorrow.",
  },
  am: {
    optedIn: (plot) =>
      `ለ${plot} የሶይሊ ማስጠንቀቂያዎች ተመዝግበዋል። ጥያቄ ለመጠየቅ ለምን፣ ምርት ለመመዝገብ ምርት፣ ለማቆም አቁም ይላኩ።`,
    optedOut:
      "ከሶይሊ መልዕክቶች ወጥተዋል። እንደገና ለመቀላቀል በማንኛውም ጊዜ ጀምር ይላኩ።",
    askYield: (plot) => `ከ${plot} ስንት ኩንታል ምርት አገኙ? ቁጥሩን ይናገሩ ወይም ይጻፉ።`,
    confirmYield: (n) =>
      `${n} ኩንታል ሰምቻለሁ። ለማረጋገጥ አዎ ይበሉ ወይም ቁጥሩን እንደገና ይላኩ።`,
    askCost: "ለግብዓት እና ለጉልበት በጠቅላላ ስንት ብር አወጡ? ቁጥሩን ይላኩ።",
    confirmCost: (n) =>
      `ጠቅላላ ወጪ ${n} ብር ሰምቻለሁ። ለማረጋገጥ አዎ ይበሉ ወይም ቁጥሩን እንደገና ይላኩ።`,
    askPrice: "የአንድ ኩንታል መሸጫ ዋጋ ስንት ብር ነበር? ቁጥሩን ይላኩ።",
    confirmPrice: (n) =>
      `በኩንታል ${n} ብር ሰምቻለሁ። ለማረጋገጥ አዎ ይበሉ ወይም ቁጥሩን እንደገና ይላኩ።`,
    harvestSaved: (plot, y, c, p) =>
      `ለ${plot} ምርቱ ተቀምጧል፦ ${y} ኩንታል፣ ወጪ ${c} ብር፣ ዋጋ ${p} ብር/ኩንታል።`,
    needNumber: "እባክዎ ቁጥር ይናገሩ ወይም ይጻፉ (ምሳሌ 12)።",
    capExceeded: "የዛሬው የመልዕክት ገደብ ደርሷል። እባክዎ ነገ እንደገና ይሞክሩ።",
  },
  om: {
    optedIn: (plot) =>
      `Akeekkachiisa Soily maasii ${plot}f galmoofteetta. Gaafachuuf MAALIIF, oomisha galmeessuuf OOMISHA, dhaabuuf DHAABI ergi.`,
    optedOut:
      "Ergaa Soily irraa baateetta. Deebitee galmaa'uuf yeroo barbaaddetti JALQABI ergi.",
    askYield: (plot) => `Maasii ${plot} irraa kuntaala meeqa oomishtee? Lakkoofsa ergi.`,
    confirmYield: (n) =>
      `Kuntaala ${n} dhaga'eera. Mirkaneessuuf EEYYEE jedhi ykn lakkoofsa irra deebi'ii ergi.`,
    askCost: "Galtee fi humnaaf waliigala qarshii meeqa baaste? Lakkoofsa ergi.",
    confirmCost: (n) =>
      `Baasii waliigalaa qarshii ${n} dhaga'eera. Mirkaneessuuf EEYYEE jedhi ykn lakkoofsa irra deebi'ii ergi.`,
    askPrice: "Gatiin gurgurtaa kuntaala tokkotti qarshii meeqa ture? Lakkoofsa ergi.",
    confirmPrice: (n) =>
      `Kuntaala tokkotti qarshii ${n} dhaga'eera. Mirkaneessuuf EEYYEE jedhi ykn lakkoofsa irra deebi'ii ergi.`,
    harvestSaved: (plot, y, c, p) =>
      `Oomishni ${plot}f olkaa'ameera: kuntaala ${y}, baasii ${c} ETB, gatii ${p} ETB/q.`,
    needNumber: "Maaloo lakkoofsa dubbadhu ykn barreessi (fkn 12).",
    capExceeded: "Daangaan ergaa har'aa guuteera. Maaloo boru yaali.",
  },
};

function isOptOutCommand(text: string): boolean {
  return /^(stop|unsubscribe|quit|cancel|አቁም|dhaabi)$/i.test(text.trim());
}

function isOptInCommand(text: string): boolean {
  return /^(start|join|subscribe|ጀምር|jalqabi)$/i.test(text.trim());
}

function isAffirmative(text: string): boolean {
  return /^(yes|y|ok|confirm|1|አዎ|እሺ|eeyyee|tole)$/i.test(text.trim());
}

function isStartHarvestCommand(text: string): boolean {
  return /(^harvest$|^record harvest$|^2$|^ምርት$|^oomisha$)/i.test(text.trim());
}

export function extractSpokenOrTypedNumber(text: string): number | null {
  const cleaned = text.replace(/,/g, "").trim();
  const match = cleaned.match(/\d+(?:\.\d+)?/);
  if (match) {
    const num = Number(match[0]);
    return Number.isFinite(num) && num >= 0 ? num : null;
  }
  const lower = cleaned.toLowerCase();
  const wordNumbers: Record<string, number> = {
    zero: 0,
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    eleven: 11,
    twelve: 12,
    fifteen: 15,
    twenty: 20,
    thirty: 30,
    forty: 40,
    fifty: 50,
  };
  for (const [word, val] of Object.entries(wordNumbers)) {
    if (new RegExp(`\\b${word}\\b`, "i").test(lower)) return val;
  }
  return null;
}

function channelQuotaKind(channel: ChannelKind): "sms" | "ivr_minutes" | null {
  if (channel === "sms") return "sms";
  if (channel === "ivr") return "ivr_minutes";
  return null;
}

async function sendChannelReply(params: {
  repo: DataRepository;
  link: ChannelLink;
  text: string;
  withVoice: boolean;
  callMinutes?: number;
}): Promise<{
  replyText: string;
  audioPath: string | null;
  blockedByCap: boolean;
  unitsUsed: number;
}> {
  const { repo, link, text, withVoice, callMinutes } = params;
  const formattedText =
    link.channel === "sms" || link.channel === "ivr" ? limitToTwoSentences(text) : text;

  const qKind = channelQuotaKind(link.channel);
  const estUnits = link.channel === "ivr" ? callMinutes ?? 0.5 : 1;
  if (qKind) {
    const q = checkAndConsumeQuota(qKind, link.owner_id, estUnits);
    if (!q.allowed) {
      return { replyText: formattedText, audioPath: null, blockedByCap: true, unitsUsed: 0 };
    }
  }

  let audioBuffer: Buffer | undefined;
  let audioMimeType: string | undefined;
  let audioPath: string | null = null;
  const speech = createSpeechProvider();

  if (
    withVoice &&
    (link.channel === "telegram" || link.channel === "ivr") &&
    speech.isConfigured() &&
    checkAndConsumeQuota("speech", link.owner_id).allowed
  ) {
    try {
      const tts = await speech.synthesize(formattedText, link.language);
      audioBuffer = tts.audio;
      audioMimeType = tts.mimeType;
      audioPath = await repo.savePrivateFile(
        link.owner_id,
        `ch-${link.channel}-${Date.now()}.wav`,
        tts.audio,
        tts.mimeType
      );
    } catch {
      audioPath = null;
    }
  }

  const adapter = createChannelAdapter(link.channel);
  const result = await adapter.sendMessage({
    recipient: link.external_user_id || link.phone_e164,
    text: formattedText,
    language: link.language,
    audioBuffer,
    audioMimeType,
  });

  await repo.addChannelLog(link.owner_id, {
    plot_id: link.plot_id,
    channel: link.channel,
    direction: "outbound",
    message_text: result.deliveredText,
    audio_path: audioPath,
    units_used: callMinutes ?? result.unitsUsed,
    unit_kind: result.unitKind,
  });

  return {
    replyText: result.deliveredText,
    audioPath,
    blockedByCap: false,
    unitsUsed: callMinutes ?? result.unitsUsed,
  };
}

export async function deliverAlertToPlotChannels(params: {
  repo: DataRepository;
  ownerId: string;
  plot: Plot;
  alert: PlotEvent;
  language?: Language;
}): Promise<Array<{ channel: ChannelKind; linkId: string; delivered: boolean; text: string; audioPath: string | null }>> {
  const { repo, ownerId, plot, alert } = params;
  const links = (await repo.listChannelLinks(ownerId, plot.id)).filter(
    (l) => l.status === "opted_in"
  );

  const results: Array<{
    channel: ChannelKind;
    linkId: string;
    delivered: boolean;
    text: string;
    audioPath: string | null;
  }> = [];

  for (const link of links) {
    const rawText = `${alert.title}. ${alert.message}`;
    const res = await sendChannelReply({
      repo,
      link,
      text: rawText,
      withVoice: link.channel === "telegram" || link.channel === "ivr",
    });
    results.push({
      channel: link.channel,
      linkId: link.id,
      delivered: !res.blockedByCap,
      text: res.replyText,
      audioPath: res.audioPath,
    });
  }
  return results;
}

export async function handleChannelInbound(params: {
  repo: DataRepository;
  channel: ChannelKind;
  phoneOrExternalId: string;
  text?: string;
  voiceBuffer?: Buffer;
  voiceMimeType?: string;
  voiceTranscriptHint?: string;
  callMinutes?: number;
}): Promise<{
  status: number;
  replyText: string;
  audioPath: string | null;
  linkStatus: string;
  harvestSaved?: HarvestRecord | null;
  sessionStep?: string;
}> {
  const { repo, channel, phoneOrExternalId } = params;
  const link = await repo.findChannelLinkByEndpoint(channel, phoneOrExternalId);
  if (!link) {
    return {
      status: 404,
      replyText: "Phone number or chat ID is not linked to a Soilly plot.",
      audioPath: null,
      linkStatus: "unlinked",
    };
  }

  const plot = await repo.getPlot(link.owner_id, link.plot_id);
  if (!plot) {
    return {
      status: 404,
      replyText: "Linked plot not found.",
      audioPath: null,
      linkStatus: link.status,
    };
  }

  const t = PROMPTS[link.language] || PROMPTS.en;
  let inboundText = (params.text || "").trim();

  // Voice note / spoken IVR input -> STT
  if (!inboundText && (params.voiceBuffer || params.voiceTranscriptHint)) {
    const speech = createSpeechProvider();
    if (params.voiceBuffer && speech.isConfigured()) {
      const spQuota = checkAndConsumeQuota("speech", link.owner_id);
      if (!spQuota.allowed) {
        return {
          status: 429,
          replyText: t.capExceeded,
          audioPath: null,
          linkStatus: link.status,
        };
      }
      const stt = await speech.transcribe(
        params.voiceBuffer,
        params.voiceMimeType || "audio/ogg",
        link.language,
        "explain"
      );
      inboundText = params.voiceTranscriptHint?.trim() || stt.text;
    } else if (params.voiceTranscriptHint) {
      inboundText = params.voiceTranscriptHint.trim();
    }
  }

  if (!inboundText) {
    return {
      status: 400,
      replyText: t.needNumber,
      audioPath: null,
      linkStatus: link.status,
    };
  }

  await repo.addChannelLog(link.owner_id, {
    plot_id: plot.id,
    channel,
    direction: "inbound",
    message_text: inboundText,
    audio_path: null,
    units_used: channel === "ivr" ? params.callMinutes ?? 0.5 : 1,
    unit_kind: channel === "ivr" ? "ivr_minute" : channel === "sms" ? "sms" : "message",
  });

  // Opt-out / Opt-in handling in farmer's language
  if (isOptOutCommand(inboundText)) {
    await repo.updateChannelLinkStatus(link.owner_id, link.id, "opted_out");
    const sent = await sendChannelReply({
      repo,
      link,
      text: t.optedOut,
      withVoice: channel === "telegram" || channel === "ivr",
    });
    return { status: 200, replyText: sent.replyText, audioPath: sent.audioPath, linkStatus: "opted_out" };
  }

  if (isOptInCommand(inboundText) || (link.status === "pending" && isAffirmative(inboundText))) {
    await repo.updateChannelLinkStatus(link.owner_id, link.id, "opted_in");
    const sent = await sendChannelReply({
      repo,
      link,
      text: t.optedIn(plot.name),
      withVoice: channel === "telegram" || channel === "ivr",
    });
    return { status: 200, replyText: sent.replyText, audioPath: sent.audioPath, linkStatus: "opted_in" };
  }

  if (link.status === "opted_out") {
    return {
      status: 200,
      replyText: t.optedOut,
      audioPath: null,
      linkStatus: "opted_out",
    };
  }

  // Load or initialize harvest session state machine
  const existingSession = await repo.getChannelSession(link.owner_id, link.id);
  const currentStep = existingSession?.step || "idle";

  const saveSession = (
    step: ChannelSession["step"],
    pending_value: number | null,
    draft_data: ChannelSession["draft_data"]
  ) =>
    repo.saveChannelSession(link.owner_id, {
      channel_link_id: link.id,
      plot_id: plot.id,
      step,
      pending_value,
      draft_data,
    });

  // Harvest flow (with mandatory read-back + "yes" confirmation before saving any number)
  if (isStartHarvestCommand(inboundText)) {
    const plan = await repo.getLatestPlan(link.owner_id, plot.id);
    await saveSession("awaiting_yield", null, {
      crop: plan?.crop || plot.last_crop || "tef",
      season: plan?.season || "Meher",
      year: new Date().getFullYear(),
    });
    const sent = await sendChannelReply({
      repo,
      link,
      text: t.askYield(plot.name),
      withVoice: channel === "telegram" || channel === "ivr",
    });
    return {
      status: 200,
      replyText: sent.replyText,
      audioPath: sent.audioPath,
      linkStatus: link.status,
      sessionStep: "awaiting_yield",
    };
  }

  if (currentStep !== "idle" && existingSession) {
    const draft = { ...existingSession.draft_data };
    const num = extractSpokenOrTypedNumber(inboundText);

    if (currentStep === "awaiting_yield") {
      if (num === null) {
        const sent = await sendChannelReply({
          repo,
          link,
          text: t.needNumber,
          withVoice: channel === "telegram" || channel === "ivr",
        });
        return { status: 200, replyText: sent.replyText, audioPath: sent.audioPath, linkStatus: link.status, sessionStep: "awaiting_yield" };
      }
      await saveSession("confirm_yield", num, draft);
      const sent = await sendChannelReply({
        repo,
        link,
        text: t.confirmYield(num),
        withVoice: channel === "telegram" || channel === "ivr",
      });
      return { status: 200, replyText: sent.replyText, audioPath: sent.audioPath, linkStatus: link.status, sessionStep: "confirm_yield" };
    }

    if (currentStep === "confirm_yield") {
      if (isAffirmative(inboundText) && existingSession.pending_value !== null) {
        draft.yield_quintal = existingSession.pending_value;
        await saveSession("awaiting_cost", null, draft);
        const sent = await sendChannelReply({
          repo,
          link,
          text: t.askCost,
          withVoice: channel === "telegram" || channel === "ivr",
        });
        return { status: 200, replyText: sent.replyText, audioPath: sent.audioPath, linkStatus: link.status, sessionStep: "awaiting_cost" };
      }
      if (num !== null) {
        await saveSession("confirm_yield", num, draft);
        const sent = await sendChannelReply({
          repo,
          link,
          text: t.confirmYield(num),
          withVoice: channel === "telegram" || channel === "ivr",
        });
        return { status: 200, replyText: sent.replyText, audioPath: sent.audioPath, linkStatus: link.status, sessionStep: "confirm_yield" };
      }
      const sent = await sendChannelReply({
        repo,
        link,
        text: t.confirmYield(existingSession.pending_value ?? 0),
        withVoice: channel === "telegram" || channel === "ivr",
      });
      return { status: 200, replyText: sent.replyText, audioPath: sent.audioPath, linkStatus: link.status, sessionStep: "confirm_yield" };
    }

    if (currentStep === "awaiting_cost") {
      if (num === null) {
        const sent = await sendChannelReply({
          repo,
          link,
          text: t.needNumber,
          withVoice: channel === "telegram" || channel === "ivr",
        });
        return { status: 200, replyText: sent.replyText, audioPath: sent.audioPath, linkStatus: link.status, sessionStep: "awaiting_cost" };
      }
      await saveSession("confirm_cost", num, draft);
      const sent = await sendChannelReply({
        repo,
        link,
        text: t.confirmCost(num),
        withVoice: channel === "telegram" || channel === "ivr",
      });
      return { status: 200, replyText: sent.replyText, audioPath: sent.audioPath, linkStatus: link.status, sessionStep: "confirm_cost" };
    }

    if (currentStep === "confirm_cost") {
      if (isAffirmative(inboundText) && existingSession.pending_value !== null) {
        draft.total_cost_etb = existingSession.pending_value;
        await saveSession("awaiting_price", null, draft);
        const sent = await sendChannelReply({
          repo,
          link,
          text: t.askPrice,
          withVoice: channel === "telegram" || channel === "ivr",
        });
        return { status: 200, replyText: sent.replyText, audioPath: sent.audioPath, linkStatus: link.status, sessionStep: "awaiting_price" };
      }
      if (num !== null) {
        await saveSession("confirm_cost", num, draft);
        const sent = await sendChannelReply({
          repo,
          link,
          text: t.confirmCost(num),
          withVoice: channel === "telegram" || channel === "ivr",
        });
        return { status: 200, replyText: sent.replyText, audioPath: sent.audioPath, linkStatus: link.status, sessionStep: "confirm_cost" };
      }
      const sent = await sendChannelReply({
        repo,
        link,
        text: t.confirmCost(existingSession.pending_value ?? 0),
        withVoice: channel === "telegram" || channel === "ivr",
      });
      return { status: 200, replyText: sent.replyText, audioPath: sent.audioPath, linkStatus: link.status, sessionStep: "confirm_cost" };
    }

    if (currentStep === "awaiting_price") {
      if (num === null) {
        const sent = await sendChannelReply({
          repo,
          link,
          text: t.needNumber,
          withVoice: channel === "telegram" || channel === "ivr",
        });
        return { status: 200, replyText: sent.replyText, audioPath: sent.audioPath, linkStatus: link.status, sessionStep: "awaiting_price" };
      }
      await saveSession("confirm_price", num, draft);
      const sent = await sendChannelReply({
        repo,
        link,
        text: t.confirmPrice(num),
        withVoice: channel === "telegram" || channel === "ivr",
      });
      return { status: 200, replyText: sent.replyText, audioPath: sent.audioPath, linkStatus: link.status, sessionStep: "confirm_price" };
    }

    if (currentStep === "confirm_price") {
      if (isAffirmative(inboundText) && existingSession.pending_value !== null) {
        const yieldQ = draft.yield_quintal ?? 0;
        const costEtb = draft.total_cost_etb ?? 0;
        const priceEtb = existingSession.pending_value;
        const saved = await repo.addHarvest(link.owner_id, {
          plot_id: plot.id,
          season: draft.season || "Meher",
          year: draft.year || new Date().getFullYear(),
          crop: draft.crop || plot.last_crop || "tef",
          yield_quintal: yieldQ,
          total_cost_etb: costEtb,
          price_etb_per_quintal: priceEtb,
          estimated_yield_quintal: null,
        });
        await saveSession("idle", null, {});
        const sent = await sendChannelReply({
          repo,
          link,
          text: t.harvestSaved(plot.name, yieldQ, costEtb, priceEtb),
          withVoice: channel === "telegram" || channel === "ivr",
        });
        return {
          status: 200,
          replyText: sent.replyText,
          audioPath: sent.audioPath,
          linkStatus: link.status,
          harvestSaved: saved,
          sessionStep: "idle",
        };
      }
      if (num !== null) {
        await saveSession("confirm_price", num, draft);
        const sent = await sendChannelReply({
          repo,
          link,
          text: t.confirmPrice(num),
          withVoice: channel === "telegram" || channel === "ivr",
        });
        return { status: 200, replyText: sent.replyText, audioPath: sent.audioPath, linkStatus: link.status, sessionStep: "confirm_price" };
      }
      const sent = await sendChannelReply({
        repo,
        link,
        text: t.confirmPrice(existingSession.pending_value ?? 0),
        withVoice: channel === "telegram" || channel === "ivr",
      });
      return { status: 200, replyText: sent.replyText, audioPath: sent.audioPath, linkStatus: link.status, sessionStep: "confirm_price" };
    }
  }

  // Otherwise: "Why?" / Plot decision-support Q&A grounded in the plot's data, plan, harvest, and latest Watch alert
  const llmQuota = checkAndConsumeQuota("llm", link.owner_id);
  if (!llmQuota.allowed) {
    return {
      status: 429,
      replyText: t.capExceeded,
      audioPath: null,
      linkStatus: link.status,
    };
  }

  const [snapshot, plan, harvests, events] = await Promise.all([
    repo.getLatestSnapshot(link.owner_id, plot.id),
    repo.getLatestPlan(link.owner_id, plot.id),
    repo.listHarvests(link.owner_id, plot.id),
    repo.listPlotEvents(link.owner_id, plot.id),
  ]);
  const harvestSummary = summarizePlotHarvests(plot, harvests);
  const latestWatchAlert =
    events.find((e) => ["dry_spell", "heavy_rain", "vegetation_drop"].includes(e.event_type)) ??
    null;

  await repo.addMessage(link.owner_id, {
    plot_id: plot.id,
    role: "user",
    text: `[${channel}] ${inboundText}`,
    language: link.language,
  });

  const isWhyAlert =
    latestWatchAlert !== null &&
    /(alert|why|rain|dry|ndvi|watch|ማስጠንቀቂያ|ለምን|akeekkachiisa|maaliif)/i.test(inboundText);

  const answer = await createLlmProvider().explainPlot({
    plot,
    snapshot,
    plan,
    harvests,
    harvestSummary,
    ...(isWhyAlert ? { alert: latestWatchAlert } : {}),
    language: link.language,
    question: inboundText,
  });

  const sent = await sendChannelReply({
    repo,
    link,
    text: answer,
    withVoice: channel === "telegram" || channel === "ivr",
    callMinutes: params.callMinutes,
  });

  await repo.addMessage(link.owner_id, {
    plot_id: plot.id,
    role: "assistant",
    text: sent.replyText,
    language: link.language,
    audio_path: sent.audioPath,
  });

  return {
    status: sent.blockedByCap ? 429 : 200,
    replyText: sent.blockedByCap ? t.capExceeded : sent.replyText,
    audioPath: sent.audioPath,
    linkStatus: link.status,
    sessionStep: "idle",
  };
}
