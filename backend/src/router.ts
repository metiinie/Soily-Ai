import { z } from "zod";
import { getRulesMetadata, generateSeasonPlan } from "./agronomy/rules-engine";
import { summarizePlotHarvests } from "./analytics/harvest-analytics";
import { getCurrentUser, signInUser, signOutUser, signUpUser } from "./auth/session";
import { createChannelAdapter, normalizeEthiopianPhone } from "./channels";
import { handleChannelInbound } from "./channels/channel-service";
import { TelegramBotAdapter } from "./channels/telegram";
import { getRepository, isSupabaseConfigured } from "./data";
import { calculatePolygonAreaHa, getGeometryCentroid } from "./geo";
import { checkAndConsumeQuota, getCapLimits, getUsageCapsStatus } from "./limits/usage-caps";
import { captureError } from "./monitoring/error-tracker";
import {
  createLlmProvider,
  createSoilProvider,
  createSpeechProvider,
  createVisionProvider,
} from "./providers";
import { sanitizePhotoCues } from "./providers/vision/types";
import {
  AdviceFeedbackCreateSchema,
  ChannelInboundSchema,
  CreateChannelLinkSchema,
  CreateFarmerSchema,
  CreatePlotEventSchema,
  CreatePlotSchema,
  CreateSeasonActivitySchema,
  HarvestCreateSchema,
  PhotoCuesSchema,
  UpdateFarmerSchema,
  UpdatePlotSchema,
  WatchPreferencesSchema,
  type ChannelKind,
  type Language,
  type PhotoCues,
} from "./types";
import { getThisWeekSummary } from "./watch/calendar-engine";
import { replayWeekForPlot, runDailyWatchForPlot } from "./watch/watch-engine";

function jsonRes(
  data: unknown,
  status = 200,
  setCookies: string[] = []
): Response {
  const headers = new Headers({ "Content-Type": "application/json" });
  for (const c of setCookies) headers.append("Set-Cookie", c);
  return new Response(JSON.stringify(data), { status, headers });
}

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

const SignUpSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  role: z.enum(["farmer", "agent"]).default("farmer"),
  language: z.enum(["en", "am", "om"]).default("en"),
  full_name: z.string().max(120).optional(),
});

const LangSchema = z.object({ language: z.enum(["en", "am", "om"]) });

const PlanReqSchema = z.object({
  season: z.enum(["Meher", "Belg"]).default("Meher"),
  year: z.number().int().min(2024).max(2035).default(new Date().getFullYear()),
  language: z.enum(["en", "am", "om"]).default("en"),
});

const ExplainSchema = z.object({
  question: z.string().trim().min(1).max(500),
  language: z.enum(["en", "am", "om"]).default("en"),
  withAudio: z.boolean().default(true),
  alertId: z.string().max(120).nullable().optional(),
});

const TtsSchema = z.object({
  text: z.string().trim().min(1).max(800),
  language: z.enum(["en", "am", "om"]).default("en"),
});

const ClientErrorSchema = z.object({
  message: z.string().trim().min(1).max(500),
  route: z.string().trim().max(200).optional(),
  stack: z.string().max(1200).optional(),
});

export async function handleApiRequest(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const pathname = url.pathname;
  const method = req.method.toUpperCase();
  const cookieHeader = req.headers.get("cookie") || "";
  const setCookies: string[] = [];

  if (pathname === "/health" && method === "GET") {
    const rulesMeta = getRulesMetadata();
    return jsonRes({
      ok: true,
      env: process.env.SOILY_ENV || process.env.NODE_ENV || "development",
      zeroKeyMode: !isSupabaseConfigured(),
      rulesValidated: rulesMeta.validated,
      rulesVersion: rulesMeta.rules_version,
      rulesSourceSystem: rulesMeta.source_system,
      uptimeSec: Math.round(process.uptime()),
      usageCaps: getUsageCapsStatus(),
    });
  }

  if (pathname === "/api/config" && method === "GET") {
    const speech = createSpeechProvider();
    const rulesMeta = getRulesMetadata();
    return jsonRes({
      env: process.env.SOILY_ENV || process.env.NODE_ENV || "development",
      speechEnabled: speech.isConfigured(),
      speechProvider: speech.name,
      zeroKeyMode: !isSupabaseConfigured(),
      rulesValidated: rulesMeta.validated,
      rulesVersion: rulesMeta.rules_version,
      rulesSourceSystem: rulesMeta.source_system,
      usageCaps: getUsageCapsStatus().limits,
    });
  }

  if (pathname === "/api/client-errors" && method === "POST") {
    const parsed = ClientErrorSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return jsonRes({ error: "Invalid error payload" }, 400);
    captureError(parsed.data.message, {
      source: "client",
      route: parsed.data.route,
      meta: parsed.data.stack ? { stack: parsed.data.stack } : undefined,
    });
    return jsonRes({ ok: true }, 202);
  }

  // Channel webhook endpoint (Telegram / SMS / IVR inbound)
  const webhookMatch = pathname.match(/^\/api\/channels\/webhook\/(telegram|sms|ivr)$/);
  if (webhookMatch && method === "POST") {
    const channel = webhookMatch[1] as ChannelKind;
    if (channel === "telegram" && process.env.TELEGRAM_WEBHOOK_SECRET) {
      const hdr = req.headers.get("x-telegram-bot-api-secret-token");
      if (hdr !== process.env.TELEGRAM_WEBHOOK_SECRET) {
        return jsonRes({ error: "Forbidden" }, 403);
      }
    }
    const raw = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const hookRepo = getRepository("", []);

    // Support native Telegram Bot API Update object as well as normalized JSON payload
    if (channel === "telegram" && raw.message && typeof raw.message === "object") {
      const msg = raw.message as {
        chat?: { id?: number | string };
        text?: string;
        voice?: { file_id?: string; mime_type?: string };
      };
      const chatId = msg.chat?.id ? String(msg.chat.id) : "";
      let voiceBuffer: Buffer | undefined;
      let voiceMimeType: string | undefined;
      if (msg.voice?.file_id) {
        const adapter = createChannelAdapter("telegram");
        if (adapter instanceof TelegramBotAdapter) {
          const downloaded = await adapter.downloadVoiceFile(msg.voice.file_id);
          voiceBuffer = downloaded.buffer;
          voiceMimeType = downloaded.mimeType;
        }
      }
      const res = await handleChannelInbound({
        repo: hookRepo,
        channel: "telegram",
        phoneOrExternalId: chatId,
        text: msg.text,
        voiceBuffer,
        voiceMimeType,
      });
      return jsonRes(res, res.status);
    }

    const parsed = ChannelInboundSchema.safeParse(raw);
    if (!parsed.success) {
      return jsonRes({ error: "Invalid inbound channel payload" }, 400);
    }
    const endpointId =
      parsed.data.external_user_id ||
      (parsed.data.phone_e164 ? normalizeEthiopianPhone(parsed.data.phone_e164) : "");
    if (!endpointId) {
      return jsonRes({ error: "phone_e164 or external_user_id is required" }, 400);
    }
    const voiceBuffer = parsed.data.voice_base64
      ? Buffer.from(parsed.data.voice_base64, "base64")
      : undefined;

    const res = await handleChannelInbound({
      repo: hookRepo,
      channel,
      phoneOrExternalId: endpointId,
      text: parsed.data.text,
      voiceBuffer,
      voiceMimeType: parsed.data.voice_mime_type,
      voiceTranscriptHint: parsed.data.voice_transcript_hint,
      callMinutes: parsed.data.call_minutes,
    });
    return jsonRes(res, res.status);
  }

  if (pathname === "/api/auth/login" && method === "POST") {
    try {
      const body = await req.json();
      const parsed = LoginSchema.safeParse(body);
      if (!parsed.success) {
        return jsonRes({ error: "Invalid email or password format" }, 400);
      }
      const user = await signInUser(
        parsed.data.email,
        parsed.data.password,
        cookieHeader,
        setCookies
      );
      return jsonRes({ user }, 200, setCookies);
    } catch (err) {
      return jsonRes(
        { error: err instanceof Error ? err.message : "Sign in failed" },
        401,
        setCookies
      );
    }
  }

  if (pathname === "/api/auth/signup" && method === "POST") {
    try {
      const body = await req.json();
      const parsed = SignUpSchema.safeParse(body);
      if (!parsed.success) {
        return jsonRes(
          { error: parsed.error.issues[0]?.message || "Invalid input" },
          400
        );
      }
      const user = await signUpUser(parsed.data, cookieHeader, setCookies);
      return jsonRes({ user }, 201, setCookies);
    } catch (err) {
      return jsonRes(
        { error: err instanceof Error ? err.message : "Sign up failed" },
        400,
        setCookies
      );
    }
  }

  if (pathname === "/api/auth/logout" && method === "POST") {
    await signOutUser(cookieHeader, setCookies);
    return jsonRes({ ok: true }, 200, setCookies);
  }

  if (pathname === "/api/auth/me") {
    const user = await getCurrentUser(cookieHeader, setCookies);
    if (!user) return jsonRes({ user: null }, 401, setCookies);
    if (method === "GET") return jsonRes({ user }, 200, setCookies);
    if (method === "PATCH") {
      const parsed = LangSchema.safeParse(await req.json());
      if (!parsed.success) return jsonRes({ error: "Invalid language" }, 400, setCookies);
      const repo = getRepository(cookieHeader, setCookies);
      await repo.updateProfileLanguage(user.id, parsed.data.language);
      return jsonRes({ language: parsed.data.language }, 200, setCookies);
    }
  }

  // Authenticated routes below
  const user = await getCurrentUser(cookieHeader, setCookies);
  if (!user) {
    return jsonRes({ error: "Unauthorized" }, 401, setCookies);
  }
  const repo = getRepository(cookieHeader, setCookies);

  if (pathname === "/api/admin/spend" && method === "GET") {
    const caps = getUsageCapsStatus();
    const recentLogs = await repo.listChannelLogs(user.id, 40);
    return jsonRes(
      {
        ...caps,
        recentLogs,
      },
      200,
      setCookies
    );
  }

  if (pathname === "/api/channels/links") {
    if (method === "GET") {
      const plotId = url.searchParams.get("plot_id") || undefined;
      const links = await repo.listChannelLinks(user.id, plotId);
      return jsonRes({ links }, 200, setCookies);
    }
    if (method === "POST") {
      const parsed = CreateChannelLinkSchema.safeParse(await req.json().catch(() => ({})));
      if (!parsed.success) {
        return jsonRes(
          { error: parsed.error.issues[0]?.message || "Invalid channel link" },
          400,
          setCookies
        );
      }
      const plot = await repo.getPlot(user.id, parsed.data.plot_id);
      if (!plot) return jsonRes({ error: "Plot not found" }, 404, setCookies);
      const link = await repo.createOrUpdateChannelLink(user.id, {
        farmer_id: plot.farmer_id,
        plot_id: plot.id,
        channel: parsed.data.channel,
        phone_e164: normalizeEthiopianPhone(parsed.data.phone_e164),
        external_user_id: parsed.data.external_user_id ?? null,
        language: parsed.data.language,
        status: parsed.data.opt_in_now ? "opted_in" : "pending",
      });
      return jsonRes({ link }, 201, setCookies);
    }
  }

  const chLinkAction = pathname.match(/^\/api\/channels\/links\/([^/]+)\/(opt-in|opt-out)$/);
  if (chLinkAction && method === "POST") {
    const linkId = decodeURIComponent(chLinkAction[1]);
    const action = chLinkAction[2];
    const updated = await repo.updateChannelLinkStatus(
      user.id,
      linkId,
      action === "opt-in" ? "opted_in" : "opted_out"
    );
    if (!updated) return jsonRes({ error: "Channel link not found" }, 404, setCookies);
    return jsonRes({ link: updated }, 200, setCookies);
  }

  if (pathname === "/api/farmers") {
    if (method === "GET") {
      const q = (url.searchParams.get("q") || "").trim().toLowerCase();
      let farmers = await repo.listFarmers(user.id);
      if (q) {
        farmers = farmers.filter(
          (f) =>
            f.name.toLowerCase().includes(q) ||
            f.village_or_woreda.toLowerCase().includes(q)
        );
      }
      return jsonRes({ farmers }, 200, setCookies);
    }
    if (method === "POST") {
      const parsed = CreateFarmerSchema.safeParse(await req.json());
      if (!parsed.success) {
        return jsonRes(
          { error: parsed.error.issues[0]?.message || "Invalid farmer details" },
          400,
          setCookies
        );
      }
      const farmer = await repo.createFarmer(user.id, {
        name: parsed.data.name,
        village_or_woreda: parsed.data.village_or_woreda,
        consent_at: new Date().toISOString(),
      });
      return jsonRes({ farmer }, 201, setCookies);
    }
  }

  const farmerMatch = pathname.match(/^\/api\/farmers\/([^/]+)$/);
  if (farmerMatch) {
    const farmerId = decodeURIComponent(farmerMatch[1]);
    if (method === "PATCH") {
      const parsed = UpdateFarmerSchema.safeParse(await req.json().catch(() => ({})));
      if (!parsed.success) {
        return jsonRes(
          { error: parsed.error.issues[0]?.message || "Invalid farmer update" },
          400,
          setCookies
        );
      }
      const updated = await repo.updateFarmer(user.id, farmerId, parsed.data);
      if (!updated) return jsonRes({ error: "Farmer not found" }, 404, setCookies);
      return jsonRes({ farmer: updated }, 200, setCookies);
    }
    if (method === "DELETE") {
      const deleted = await repo.deleteFarmer(user.id, farmerId);
      if (!deleted) return jsonRes({ error: "Farmer not found" }, 404, setCookies);
      return jsonRes({ ok: true }, 200, setCookies);
    }
  }

  if (pathname === "/api/media/upload" && method === "POST") {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return jsonRes({ error: "Missing file" }, 400, setCookies);
    }
    if (file.size > 5 * 1024 * 1024) {
      return jsonRes({ error: "File too large (max 5 MB)" }, 413, setCookies);
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const storage_path = await repo.savePrivateFile(
      user.id,
      file.name || "upload.bin",
      buffer,
      file.type || "application/octet-stream"
    );
    return jsonRes({ storage_path }, 201, setCookies);
  }

  if (pathname.startsWith("/api/media/") && method === "GET") {
    const storagePath = decodeURIComponent(pathname.slice("/api/media/".length));
    const file = await repo.readPrivateFile(user.id, storagePath);
    if (!file) return jsonRes({ error: "Not found" }, 404, setCookies);
    const headers = new Headers({
      "Content-Type": file.mimeType,
      "Cache-Control": "private, max-age=3600",
    });
    for (const c of setCookies) headers.append("Set-Cookie", c);
    return new Response(new Uint8Array(file.buffer), { status: 200, headers });
  }

  if (pathname === "/api/speech/stt" && method === "POST") {
    const speech = createSpeechProvider();
    if (!speech.isConfigured()) {
      return jsonRes({ error: "Speech provider is not configured" }, 503, setCookies);
    }
    const form = await req.formData();
    const audio = form.get("audio");
    const langRaw = String(form.get("language") || "en");
    const hintKey = String(form.get("hintKey") || "explain");
    const language: Language = langRaw === "am" || langRaw === "om" ? langRaw : "en";
    if (!(audio instanceof File)) {
      return jsonRes({ error: "Missing audio file" }, 400, setCookies);
    }
    const { maxAudioBytes } = getCapLimits();
    if (audio.size > maxAudioBytes) {
      return jsonRes(
        { error: `Audio too large (max ${Math.round(maxAudioBytes / 1024)} KB)` },
        413,
        setCookies
      );
    }
    const quota = checkAndConsumeQuota("speech", user.id);
    if (!quota.allowed) {
      return jsonRes(
        { error: quota.error, code: "USAGE_CAP_EXCEEDED", kind: "speech", scope: quota.scope },
        429,
        setCookies
      );
    }
    const buffer = Buffer.from(await audio.arrayBuffer());
    const result = await speech.transcribe(
      buffer,
      audio.type || "audio/webm",
      language,
      hintKey
    );
    return jsonRes(result, 200, setCookies);
  }

  if (pathname === "/api/speech/tts" && method === "POST") {
    const speech = createSpeechProvider();
    if (!speech.isConfigured()) {
      return jsonRes({ error: "Speech provider is not configured" }, 503, setCookies);
    }
    const parsed = TtsSchema.safeParse(await req.json());
    if (!parsed.success) {
      return jsonRes({ error: "Invalid TTS payload" }, 400, setCookies);
    }
    const quota = checkAndConsumeQuota("speech", user.id);
    if (!quota.allowed) {
      return jsonRes(
        { error: quota.error, code: "USAGE_CAP_EXCEEDED", kind: "speech", scope: quota.scope },
        429,
        setCookies
      );
    }
    const result = await speech.synthesize(parsed.data.text, parsed.data.language);
    const headers = new Headers({
      "Content-Type": result.mimeType,
      "X-Speech-Provider": result.provider,
    });
    for (const c of setCookies) headers.append("Set-Cookie", c);
    return new Response(new Uint8Array(result.audio), { status: 200, headers });
  }

  if (pathname === "/api/plots") {
    if (method === "GET") {
      const q = (url.searchParams.get("q") || "").trim().toLowerCase();
      const needsVisitParam = url.searchParams.get("needs_visit");
      let plots = await repo.listPlots(user.id);
      if (q) {
        plots = plots.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            (p.farmer_name || "").toLowerCase().includes(q) ||
            (p.village_or_woreda || "").toLowerCase().includes(q) ||
            (p.last_crop || "").toLowerCase().includes(q)
        );
      }
      if (needsVisitParam === "true") {
        plots = plots.filter((p) => Boolean(p.needs_visit));
      }
      return jsonRes({ plots }, 200, setCookies);
    }
    if (method === "POST") {
      const parsed = CreatePlotSchema.safeParse(await req.json());
      if (!parsed.success) {
        return jsonRes(
          { error: parsed.error.issues[0]?.message || "Invalid plot payload" },
          400,
          setCookies
        );
      }
      let farmerId = parsed.data.farmer_id;
      if (!farmerId && parsed.data.new_farmer) {
        const farmer = await repo.createFarmer(user.id, {
          name: parsed.data.new_farmer.name,
          village_or_woreda: parsed.data.new_farmer.village_or_woreda,
          consent_at: new Date().toISOString(),
        });
        farmerId = farmer.id;
      }
      if (!farmerId) return jsonRes({ error: "Missing farmer" }, 400, setCookies);

      const plot = await repo.createPlot(user.id, {
        farmer_id: farmerId,
        name: parsed.data.name,
        geometry: parsed.data.geometry,
        area_ha: parsed.data.area_ha,
        last_crop: parsed.data.last_crop,
        inputs_used: parsed.data.inputs_used,
        problems: parsed.data.problems,
      });

      if (parsed.data.photo_storage_path) {
        await repo.addPlotMedia(user.id, {
          plot_id: plot.id,
          kind: "soil_photo",
          storage_path: parsed.data.photo_storage_path,
        });
      }

      if (parsed.data.voice_answers) {
        for (const va of parsed.data.voice_answers) {
          if (va.storage_path || va.transcript) {
            await repo.addPlotMedia(user.id, {
              plot_id: plot.id,
              kind: "voice_answer",
              question_key: va.question_key,
              storage_path: va.storage_path || "",
              transcript: va.transcript,
            });
          }
        }
      }

      return jsonRes({ plot }, 201, setCookies);
    }
  }

  // /api/plots/:id[/subroute]
  const plotMatch = pathname.match(
    /^\/api\/plots\/([^/]+)(?:\/(snapshot|plan|explain|harvest|events|feedback|activities|watch))?$/
  );
  if (plotMatch) {
    const plotId = decodeURIComponent(plotMatch[1]);
    const sub = plotMatch[2];
    const plot = await repo.getPlot(user.id, plotId);
    if (!plot) return jsonRes({ error: "Plot not found" }, 404, setCookies);

    if (!sub && method === "GET") {
      const langParam = url.searchParams.get("lang");
      const reqLang: Language = langParam === "am" || langParam === "om" ? langParam : "en";
      const [snapshot, plan, harvests, media, messages, events, feedback, activities, indicators, channel_links] =
        await Promise.all([
          repo.getLatestSnapshot(user.id, plotId),
          repo.getLatestPlan(user.id, plotId),
          repo.listHarvests(user.id, plotId),
          repo.listPlotMedia(user.id, plotId),
          repo.listMessages(user.id, plotId),
          repo.listPlotEvents(user.id, plotId),
          repo.listFeedback(user.id, plotId),
          repo.listActivities(user.id, plotId),
          repo.listIndicators(user.id, plotId),
          repo.listChannelLinks(user.id, plotId),
        ]);
      const harvest_summary = summarizePlotHarvests(plot, harvests);
      const this_week = getThisWeekSummary({ plot, activities, plan, language: reqLang });
      return jsonRes(
        {
          plot,
          snapshot,
          plan,
          harvests,
          harvest_summary,
          media,
          messages,
          events,
          feedback,
          activities,
          indicators,
          this_week,
          channel_links,
        },
        200,
        setCookies
      );
    }

    if (!sub && method === "PATCH") {
      const parsed = UpdatePlotSchema.safeParse(await req.json().catch(() => ({})));
      if (!parsed.success) {
        return jsonRes(
          { error: parsed.error.issues[0]?.message || "Invalid plot update" },
          400,
          setCookies
        );
      }
      const nextAreaHa =
        parsed.data.area_ha ??
        (parsed.data.geometry?.type === "Polygon"
          ? calculatePolygonAreaHa(parsed.data.geometry.coordinates[0]) || plot.area_ha
          : undefined);
      const needsVisitPatch =
        parsed.data.needs_visit !== undefined
          ? {
              needs_visit: parsed.data.needs_visit,
              needs_visit_at: parsed.data.needs_visit ? new Date().toISOString() : null,
              needs_visit_note: parsed.data.needs_visit
                ? parsed.data.needs_visit_note ?? plot.needs_visit_note ?? null
                : null,
            }
          : {};
      const updated = await repo.updatePlot(user.id, plotId, {
        ...parsed.data,
        ...needsVisitPatch,
        ...(nextAreaHa !== undefined ? { area_ha: nextAreaHa } : {}),
      });
      if (!updated) return jsonRes({ error: "Plot not found" }, 404, setCookies);

      if (parsed.data.needs_visit === true) {
        await repo.addPlotEvent(user.id, {
          plot_id: plotId,
          event_type: "needs_visit",
          title: "Plot marked for field visit",
          message: parsed.data.needs_visit_note || "Development agent flagged this plot for follow-up.",
          source: "agent",
        });
      }
      return jsonRes({ plot: updated }, 200, setCookies);
    }

    if (sub === "snapshot" && method === "POST") {
      const body = (await req.json().catch(() => ({}))) as {
        force?: boolean;
        reanalyzePhoto?: boolean;
      };
      const existing = await repo.getLatestSnapshot(user.id, plotId);
      if (!body.force && existing) {
        return jsonRes({ snapshot: existing, cached: true }, 200, setCookies);
      }

      const { lat, lon } = getGeometryCentroid(plot.geometry);
      let soilData;
      try {
        soilData = await createSoilProvider().getSoilSnapshot(lat, lon);
      } catch (err) {
        return jsonRes(
          { error: err instanceof Error ? err.message : "Soil provider error", retryable: true },
          502,
          setCookies
        );
      }

      let photoCues: PhotoCues | null = existing?.photo_cues ?? null;
      if (!photoCues || body.reanalyzePhoto) {
        const media = await repo.listPlotMedia(user.id, plotId);
        const soilPhoto = media.find((m) => m.kind === "soil_photo" && m.storage_path);
        if (soilPhoto) {
          try {
            const file = await repo.readPrivateFile(user.id, soilPhoto.storage_path);
            if (file) {
              photoCues = await createVisionProvider().analyzeSoilPhoto(
                file.buffer,
                file.mimeType
              );
            }
          } catch {
            photoCues = {
              indicative: true,
              colour: "Dark brown",
              surface_condition: "Crumbly / tilled",
              erosion_signs: "None visible",
              confidence: "low",
            };
          }
        }
      }

      const snapshot = await repo.saveSnapshot(user.id, {
        plot_id: plotId,
        source: soilData.source,
        depth: soilData.depth,
        properties: soilData.properties,
        photo_cues: photoCues,
      });
      return jsonRes({ snapshot, cached: false }, 201, setCookies);
    }

    if (sub === "snapshot" && method === "PATCH") {
      const body = await req.json();
      const parsed = PhotoCuesSchema.safeParse({ ...body, indicative: true });
      if (!parsed.success) return jsonRes({ error: "Invalid photo cues" }, 400, setCookies);
      const cleanCues = sanitizePhotoCues(parsed.data);
      const existing = await repo.getLatestSnapshot(user.id, plotId);
      if (!existing) {
        const snapshot = await repo.saveSnapshot(user.id, {
          plot_id: plotId,
          source: "manual-cues",
          depth: "0-20cm",
          properties: {},
          photo_cues: cleanCues,
        });
        return jsonRes({ snapshot }, 200, setCookies);
      }
      const updated = await repo.updateSnapshotPhotoCues(user.id, plotId, cleanCues);
      return jsonRes({ snapshot: updated }, 200, setCookies);
    }

    if (sub === "plan" && method === "POST") {
      const body = await req.json().catch(() => ({}));
      const parsed = PlanReqSchema.safeParse(body);
      if (!parsed.success) return jsonRes({ error: "Invalid plan request" }, 400, setCookies);
      const [snapshot, harvests] = await Promise.all([
        repo.getLatestSnapshot(user.id, plotId),
        repo.listHarvests(user.id, plotId),
      ]);
      const generated = generateSeasonPlan({
        plot,
        snapshot,
        season: parsed.data.season,
        year: parsed.data.year,
        language: parsed.data.language,
        harvests,
      });
      const plan = await repo.savePlan(user.id, {
        plot_id: plotId,
        season: parsed.data.season,
        year: parsed.data.year,
        crop: generated.crop,
        ranked_options: generated.ranked_options,
        recommendations: generated.recommendations,
        rules_version: generated.rules_version,
        source_system: generated.source_system,
        validated: generated.validated,
      });
      return jsonRes({ plan }, 201, setCookies);
    }

    if (sub === "explain" && method === "POST") {
      const contentType = req.headers.get("content-type") || "";
      let question = "";
      let language: Language = "en";
      let withAudio = true;
      let alertId: string | null = null;

      if (contentType.includes("multipart/form-data")) {
        const form = await req.formData();
        const audio = form.get("audio");
        const langVal = String(form.get("language") || "en");
        language = langVal === "am" || langVal === "om" ? langVal : "en";
        const alertVal = form.get("alertId");
        alertId = alertVal ? String(alertVal) : null;
        const speech = createSpeechProvider();
        if (audio instanceof File && speech.isConfigured()) {
          const { maxAudioBytes } = getCapLimits();
          if (audio.size > maxAudioBytes) {
            return jsonRes({ error: "Audio file too large" }, 413, setCookies);
          }
          const speechQuota = checkAndConsumeQuota("speech", user.id);
          if (!speechQuota.allowed) {
            return jsonRes(
              { error: speechQuota.error, code: "USAGE_CAP_EXCEEDED", kind: "speech" },
              429,
              setCookies
            );
          }
          const buf = Buffer.from(await audio.arrayBuffer());
          const stt = await speech.transcribe(buf, audio.type || "audio/webm", language, "explain");
          question = stt.text;
        } else {
          question = String(form.get("question") || "").trim();
        }
      } else {
        const parsed = ExplainSchema.safeParse(await req.json());
        if (!parsed.success) return jsonRes({ error: "Invalid question" }, 400, setCookies);
        question = parsed.data.question;
        language = parsed.data.language;
        withAudio = parsed.data.withAudio;
        alertId = parsed.data.alertId ?? null;
      }

      if (!question) return jsonRes({ error: "Question is required" }, 400, setCookies);

      const llmQuota = checkAndConsumeQuota("llm", user.id);
      if (!llmQuota.allowed) {
        return jsonRes(
          { error: llmQuota.error, code: "USAGE_CAP_EXCEEDED", kind: "llm", scope: llmQuota.scope },
          429,
          setCookies
        );
      }

      const [snapshot, plan, harvests, events] = await Promise.all([
        repo.getLatestSnapshot(user.id, plotId),
        repo.getLatestPlan(user.id, plotId),
        repo.listHarvests(user.id, plotId),
        alertId ? repo.listPlotEvents(user.id, plotId) : Promise.resolve([]),
      ]);
      const harvestSummary = summarizePlotHarvests(plot, harvests);
      const alert = alertId ? events.find((e) => e.id === alertId) ?? null : null;

      const userMessage = await repo.addMessage(user.id, {
        plot_id: plotId,
        role: "user",
        text: question,
        language,
      });

      const answerText = await createLlmProvider().explainPlot({
        plot,
        snapshot,
        plan,
        harvests,
        harvestSummary,
        alert,
        language,
        question,
      });

      let audioPath: string | null = null;
      const speech = createSpeechProvider();
      if (withAudio && speech.isConfigured()) {
        const ttsQuota = checkAndConsumeQuota("speech", user.id);
        if (ttsQuota.allowed) {
          try {
            const tts = await speech.synthesize(answerText, language);
            audioPath = await repo.savePrivateFile(
              user.id,
              `explain-${Date.now()}.wav`,
              tts.audio,
              tts.mimeType
            );
          } catch (err) {
            console.warn("[explain] TTS synthesis skipped:", err);
          }
        }
      }

      const assistantMessage = await repo.addMessage(user.id, {
        plot_id: plotId,
        role: "assistant",
        text: answerText,
        language,
        audio_path: audioPath,
      });

      return jsonRes({ userMessage, assistantMessage }, 200, setCookies);
    }

    if (sub === "harvest") {
      if (method === "GET") {
        const harvests = await repo.listHarvests(user.id, plotId);
        const harvest_summary = summarizePlotHarvests(plot, harvests);
        return jsonRes({ harvests, harvest_summary }, 200, setCookies);
      }
      if (method === "POST") {
        const parsed = HarvestCreateSchema.safeParse(await req.json());
        if (!parsed.success) {
          return jsonRes(
            { error: parsed.error.issues[0]?.message || "Invalid harvest record" },
            400,
            setCookies
          );
        }
        const harvest = await repo.addHarvest(user.id, {
          plot_id: plotId,
          season: parsed.data.season,
          year: parsed.data.year,
          crop: parsed.data.crop,
          yield_quintal: parsed.data.yield_quintal,
          total_cost_etb: parsed.data.total_cost_etb,
          price_etb_per_quintal: parsed.data.price_etb_per_quintal,
          estimated_yield_quintal: parsed.data.estimated_yield_quintal ?? null,
        });
        const allHarvests = await repo.listHarvests(user.id, plotId);
        const harvest_summary = summarizePlotHarvests(plot, allHarvests);
        return jsonRes({ harvest, harvest_summary }, 201, setCookies);
      }
    }

    if (sub === "events") {
      if (method === "GET") {
        const events = await repo.listPlotEvents(user.id, plotId);
        return jsonRes({ events }, 200, setCookies);
      }
      if (method === "POST") {
        const parsed = CreatePlotEventSchema.safeParse(await req.json().catch(() => ({})));
        if (!parsed.success) {
          return jsonRes(
            { error: parsed.error.issues[0]?.message || "Invalid plot event" },
            400,
            setCookies
          );
        }
        const event = await repo.addPlotEvent(user.id, {
          plot_id: plotId,
          ...parsed.data,
        });
        return jsonRes({ event }, 201, setCookies);
      }
    }

    if (sub === "feedback") {
      if (method === "GET") {
        const feedback = await repo.listFeedback(user.id, plotId);
        return jsonRes({ feedback }, 200, setCookies);
      }
      if (method === "POST") {
        const parsed = AdviceFeedbackCreateSchema.safeParse(await req.json().catch(() => ({})));
        if (!parsed.success) {
          return jsonRes(
            { error: parsed.error.issues[0]?.message || "Invalid feedback" },
            400,
            setCookies
          );
        }
        const entry = await repo.addFeedback(user.id, {
          plot_id: plotId,
          screen: parsed.data.screen,
          helpful: parsed.data.helpful ?? null,
          problem_report: parsed.data.problem_report ?? null,
          language: parsed.data.language,
          plan_id: parsed.data.plan_id ?? null,
          message_id: parsed.data.message_id ?? null,
        });
        return jsonRes({ feedback: entry }, 201, setCookies);
      }
    }

    if (sub === "activities") {
      if (method === "GET") {
        const activities = await repo.listActivities(user.id, plotId);
        return jsonRes({ activities }, 200, setCookies);
      }
      if (method === "POST") {
        const parsed = CreateSeasonActivitySchema.safeParse(await req.json().catch(() => ({})));
        if (!parsed.success) {
          return jsonRes(
            { error: parsed.error.issues[0]?.message || "Invalid season activity" },
            400,
            setCookies
          );
        }
        const activity = await repo.addActivity(user.id, {
          plot_id: plotId,
          season: parsed.data.season,
          year: parsed.data.year,
          crop: parsed.data.crop,
          planting_date: parsed.data.planting_date ?? null,
          activity_type: parsed.data.activity_type,
          input_type: parsed.data.input_type,
          amount: parsed.data.amount,
          activity_date: parsed.data.activity_date,
          notes: parsed.data.notes,
          voice_path: parsed.data.voice_path ?? null,
        });
        return jsonRes({ activity }, 201, setCookies);
      }
    }

    if (sub === "watch") {
      if (method === "GET") {
        const langParam = url.searchParams.get("lang");
        const reqLang: Language = langParam === "am" || langParam === "om" ? langParam : "en";
        const [activities, plan, indicators, events] = await Promise.all([
          repo.listActivities(user.id, plotId),
          repo.getLatestPlan(user.id, plotId),
          repo.listIndicators(user.id, plotId),
          repo.listPlotEvents(user.id, plotId),
        ]);
        const this_week = getThisWeekSummary({ plot, activities, plan, language: reqLang });
        return jsonRes(
          {
            this_week,
            indicators,
            events,
            muted_alert_types: plot.muted_alert_types || [],
          },
          200,
          setCookies
        );
      }
      if (method === "PATCH") {
        const parsed = WatchPreferencesSchema.safeParse(await req.json().catch(() => ({})));
        if (!parsed.success) {
          return jsonRes({ error: "Invalid watch preferences" }, 400, setCookies);
        }
        const updated = await repo.updatePlot(user.id, plotId, {
          muted_alert_types: parsed.data.muted_alert_types,
        });
        return jsonRes({ plot: updated }, 200, setCookies);
      }
      if (method === "POST") {
        const body = (await req.json().catch(() => ({}))) as {
          mode?: "daily" | "replay";
          language?: Language;
          observedDate?: string;
          days?: Parameters<typeof replayWeekForPlot>[0]["days"];
        };
        const lang: Language =
          body.language === "am" || body.language === "om" ? body.language : "en";
        if (body.mode === "replay" && Array.isArray(body.days) && body.days.length > 0) {
          const result = await replayWeekForPlot({
            repo,
            ownerId: user.id,
            plot,
            language: lang,
            days: body.days,
          });
          return jsonRes(result, 200, setCookies);
        }
        const observedDate = body.observedDate || new Date().toISOString().slice(0, 10);
        const result = await runDailyWatchForPlot({
          repo,
          ownerId: user.id,
          plot,
          language: lang,
          dayInput: { observedDate },
        });
        return jsonRes(result, 200, setCookies);
      }
    }
  }

  return jsonRes({ error: "Not found" }, 404, setCookies);
}
