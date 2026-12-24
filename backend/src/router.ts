import fs from "fs";
import path from "path";
import { z } from "zod";
import { getRulesMetadata, generateSeasonPlan } from "./agronomy/rules-engine";
import { summarizePlotHarvests } from "./analytics/harvest-analytics";
import {
  buildSeasonOverSeasonComparison,
  computeOrgDashboard,
} from "./analytics/org-analytics";
import {
  buildFarmerReportCsv,
  buildFarmerReportPdf,
  buildOrgReportCsv,
  buildOrgReportPdf,
} from "./reports/season-report";
import { getCurrentUser, signInUser, signOutUser, signUpUser } from "./auth/session";
import {
  createChannelAdapter,
  normalizeEthiopianPhone,
  verifyChannelWebhookRequest,
} from "./channels";
import { handleChannelInbound } from "./channels/channel-service";
import { TelegramBotAdapter } from "./channels/telegram";
import { getRepository } from "./data";
import { calculatePolygonAreaHa, getGeometryCentroid } from "./geo";
import { createLanguageSchema, isSupportedLanguage, loadLanguagesRegistry } from "./i18n/languages";
import { evaluateYieldModels, selectActiveYieldEstimate } from "./learning/eval-harness";
import { getModelSwitchMode, setModelSwitchMode } from "./learning/model-registry";
import { estimateFarmerProfit } from "./learning/profit-model";
import { buildSoilCalibrationRecord } from "./learning/soil-calibration";
import { checkAndConsumeQuota, getCapLimits, getUsageCapsStatus } from "./limits/usage-caps";
import {
  createAgronomyGuidanceAdapter,
  createPartnerChannelIntegrationAdapter,
} from "./integrations";
import { captureError } from "./monitoring/error-tracker";
import { getOpsDashboardSnapshot, logStructured } from "./monitoring/telemetry";
import { checkRateLimit, getRateLimiterStats } from "./security/rate-limiter";
import {
  buildFarmerProductionRecordPdf,
  buildVerifiedProductionRecord,
  signShareLinkToken,
  verifyProductionRecordSignature,
  verifyShareLinkToken,
} from "./sharing/production-record";
import {
  createLlmProvider,
  createSoilProvider,
  createSpeechProvider,
  createVisionProvider,
} from "./providers";
import { sanitizePhotoCues } from "./providers/vision/types";
import {
  AddOrgMemberSchema,
  AdviceFeedbackCreateSchema,
  ChannelInboundSchema,
  ConsentScopeSchema,
  CreateChannelLinkSchema,
  CreateConsentGrantSchema,
  CreateFarmerSchema,
  CreateOrgSchema,
  CreatePlotEventSchema,
  CreatePlotSchema,
  CreateSeasonActivitySchema,
  HarvestCreateSchema,
  ModelSwitchSchema,
  PhotoCuesSchema,
  SoilCalibrationCreateSchema,
  UpdateFarmerSchema,
  UpdatePlotSchema,
  WatchPreferencesSchema,
  type ChannelKind,
  type ConsentScope,
  type Language,
  type PhotoCues,
  type Season,
} from "./types";
import { getThisWeekSummary } from "./watch/calendar-engine";
import { replayWeekForPlot, runDailyWatchForPlot } from "./watch/watch-engine";

function jsonRes(
  data: unknown,
  status = 200,
  setCookies: string[] = [],
  extraHeaders: Record<string, string> = {}
): Response {
  const headers = new Headers({
    "Content-Type": "application/json",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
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
  role: z.enum(["farmer", "agent", "partner"]).default("farmer"),
  language: createLanguageSchema().default("en"),
  full_name: z.string().max(120).optional(),
});

const LangSchema = z.object({ language: createLanguageSchema() });

const PlanReqSchema = z.object({
  season: z.enum(["Meher", "Belg"]).default("Meher"),
  year: z.number().int().min(2024).max(2035).default(new Date().getFullYear()),
  language: createLanguageSchema().default("en"),
});

const ExplainSchema = z.object({
  question: z.string().trim().min(1).max(500),
  language: createLanguageSchema().default("en"),
  withAudio: z.boolean().default(true),
  alertId: z.string().max(120).nullable().optional(),
});

const TtsSchema = z.object({
  text: z.string().trim().min(1).max(800),
  language: createLanguageSchema().default("en"),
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

  if (pathname !== "/health" && process.env.RATE_LIMIT_DISABLED !== "true") {
    const clientIp =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-test-client") ||
      "local";
    const isSensitive =
      pathname.startsWith("/api/auth/") || pathname.startsWith("/api/share/");
    const rate = checkRateLimit({
      key: `${clientIp}:${isSensitive ? "sensitive" : "general"}`,
      isSensitiveAuthOrShare: isSensitive,
    });
    if (!rate.allowed) {
      logStructured("warn", "security.rate_limited", {
        pathname,
        method,
        clientIp,
        limit: rate.limit,
      });
      return jsonRes(
        { error: "Too many requests. Please slow down and retry shortly.", retryAfterSec: rate.retryAfterSec },
        429,
        setCookies,
        { "Retry-After": String(rate.retryAfterSec) }
      );
    }
  }

  if (pathname === "/health" && method === "GET") {
    const rulesMeta = getRulesMetadata();
    const envName = process.env.SOILY_ENV || process.env.NODE_ENV || "development";
    const isProduction = envName === "production";
    return jsonRes({
      ok: true,
      env: envName,
      database: "sqlite",
      rulesValidated: rulesMeta.validated,
      rulesVersion: rulesMeta.rules_version,
      uptimeSec: Math.round(process.uptime()),
      ...(isProduction
        ? {}
        : {
            zeroKeyMode: true,
            rulesSourceSystem: rulesMeta.source_system,
            usageCaps: getUsageCapsStatus(),
          }),
    });
  }

  if (pathname === "/api/config" && method === "GET") {
    const speech = createSpeechProvider();
    const rulesMeta = getRulesMetadata();
    const langReg = loadLanguagesRegistry();
    return jsonRes({
      env: process.env.SOILY_ENV || process.env.NODE_ENV || "development",
      database: "sqlite",
      speechEnabled: speech.isConfigured(),
      speechProvider: speech.name,
      zeroKeyMode: true,
      rulesValidated: rulesMeta.validated,
      rulesVersion: rulesMeta.rules_version,
      rulesSourceSystem: rulesMeta.source_system,
      usageCaps: getUsageCapsStatus().limits,
      supportedLanguages: langReg.languages,
      defaultLanguage: langReg.defaultLanguage,
    });
  }

  const i18nMatch = pathname.match(/^\/api\/i18n\/([a-z]{2,10})$/);
  if (i18nMatch && method === "GET") {
    const code = i18nMatch[1];
    if (!isSupportedLanguage(code)) {
      return jsonRes({ error: "Language not configured in config/languages.json" }, 404);
    }
    const candidates = [
      path.resolve(process.cwd(), "frontend", "src", "i18n", `${code}.json`),
      path.resolve(process.cwd(), "..", "frontend", "src", "i18n", `${code}.json`),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) {
        const dictionary = JSON.parse(fs.readFileSync(c, "utf-8")) as Record<string, unknown>;
        return jsonRes({ code, dictionary }, 200);
      }
    }
    return jsonRes({ error: "Translation JSON file not found" }, 404);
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

  // Expiring consent-based share verification endpoint (signed HMAC link + active grant check)
  const shareMatch = pathname.match(/^\/api\/share\/([^/]+)(?:\/(pdf))?$/);
  if (shareMatch && method === "GET") {
    const token = decodeURIComponent(shareMatch[1]);
    const sub = shareMatch[2];
    const decoded = verifyShareLinkToken(token);
    if (!decoded || new Date(decoded.expiresAt).getTime() <= Date.now()) {
      return jsonRes({ error: "Share link is invalid or expired" }, 410);
    }
    const publicRepo = getRepository("", []);
    const found = await publicRepo.getConsentGrantPublicById(decoded.grantId);
    if (!found) {
      return jsonRes({ error: "Shared record not found" }, 404);
    }
    if (found.grant.revoked_at) {
      return jsonRes({ error: "Access was revoked by the farmer", revoked: true }, 403);
    }
    if (new Date(found.grant.expires_at).getTime() <= Date.now()) {
      return jsonRes({ error: "Consent grant has expired", expired: true }, 410);
    }

    const record = buildVerifiedProductionRecord({
      farmer: found.farmer,
      plots: found.plots,
      harvests: found.harvests,
      activities: found.activities,
      scopes: found.grant.scopes,
      grant: found.grant,
    });

    await publicRepo.addConsentAuditLog({
      owner_id: found.grant.owner_id,
      grant_id: found.grant.id,
      farmer_id: found.farmer.id,
      actor_id: null,
      actor_email: found.grant.partner_email,
      action: sub === "pdf" ? "pdf_download" : "link_access",
      scopes_accessed: found.grant.scopes,
      channel: sub === "pdf" ? "pdf" : "share_link",
      note: sub === "pdf" ? "Expiring link signed PDF downloaded" : "Expiring link viewed",
    });

    if (sub === "pdf") {
      const pdf = buildFarmerProductionRecordPdf(record);
      return new Response(new Uint8Array(pdf), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="soily-verified-${found.farmer.id.slice(0, 8)}.pdf"`,
        },
      });
    }

    return jsonRes(
      {
        verified: verifyProductionRecordSignature(record),
        partner_name: found.grant.partner_name,
        partner_kind: found.grant.partner_kind,
        granted_at: found.grant.granted_at,
        expires_at: found.grant.expires_at,
        consent_language: found.grant.consent_language,
        record,
      },
      200
    );
  }

  // Channel webhook endpoint (Telegram / SMS / IVR inbound)
  const webhookMatch = pathname.match(/^\/api\/channels\/webhook\/(telegram|sms|ivr)$/);
  if (webhookMatch && method === "POST") {
    const channel = webhookMatch[1] as ChannelKind;
    const authCheck = verifyChannelWebhookRequest(channel, req.headers);
    if (!authCheck.allowed) {
      return jsonRes({ error: authCheck.error }, authCheck.status);
    }

    const rawBytes = Buffer.from(await req.arrayBuffer());
    if (rawBytes.byteLength > 256 * 1024) {
      return jsonRes({ error: "Webhook payload too large" }, 413);
    }
    let raw: Record<string, unknown> = {};
    try {
      raw = rawBytes.byteLength > 0 ? (JSON.parse(rawBytes.toString("utf-8")) as Record<string, unknown>) : {};
    } catch {
      return jsonRes({ error: "Invalid JSON webhook payload" }, 400);
    }

    const hookRepo = getRepository("", []);
    const headerEventId = req.headers.get("x-webhook-event-id");
    const rawEventId =
      raw.update_id !== undefined
        ? String(raw.update_id)
        : raw.event_id !== undefined
          ? String(raw.event_id)
          : headerEventId
            ? headerEventId.trim()
            : "";
    if (rawEventId) {
      const claimed = await hookRepo.tryClaimWebhookEvent(channel, rawEventId);
      if (!claimed) {
        return jsonRes({ ok: true, duplicate: true }, 200);
      }
    }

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

  if (pathname === "/api/integrations/status" && method === "GET") {
    const agronomyAdapter = createAgronomyGuidanceAdapter();
    const partnerChannelAdapter = createPartnerChannelIntegrationAdapter();
    return jsonRes(
      {
        adapters: [agronomyAdapter.descriptor, partnerChannelAdapter.descriptor],
      },
      200,
      setCookies
    );
  }

  if (pathname === "/api/ops/status" && method === "GET") {
    if (user.role === "partner") {
      return jsonRes({ error: "Partner accounts cannot access internal ops status" }, 403, setCookies);
    }
    const langReg = loadLanguagesRegistry();
    return jsonRes(
      {
        ...getOpsDashboardSnapshot(),
        rateLimiter: getRateLimiterStats(),
        supportedLanguages: langReg.languages,
      },
      200,
      setCookies
    );
  }

  // Read-only partner endpoints (accessible by role=partner, strictly scoped to active non-revoked grants)
  if (pathname === "/api/partner/records" && method === "GET") {
    if (user.role !== "partner") {
      return jsonRes({ error: "Partner account required" }, 403, setCookies);
    }
    const granted = await repo.listPartnerGrantedData(user.id, user.email);
    const records = await Promise.all(
      granted.map(async (item) => {
        const record = buildVerifiedProductionRecord({
          farmer: item.farmer,
          plots: item.plots,
          harvests: item.harvests,
          activities: item.activities,
          scopes: item.grant.scopes,
          grant: item.grant,
        });
        await repo.addConsentAuditLog({
          owner_id: item.grant.owner_id,
          grant_id: item.grant.id,
          farmer_id: item.farmer.id,
          actor_id: user.id,
          actor_email: user.email,
          action: "view",
          scopes_accessed: item.grant.scopes,
          channel: "partner_portal",
          note: "Read-only partner record view",
        });
        return {
          grant_id: item.grant.id,
          partner_name: item.grant.partner_name,
          partner_kind: item.grant.partner_kind,
          granted_at: item.grant.granted_at,
          expires_at: item.grant.expires_at,
          consent_language: item.grant.consent_language,
          scopes: item.grant.scopes,
          verified: verifyProductionRecordSignature(record),
          record,
        };
      })
    );
    return jsonRes({ records, count: records.length }, 200, setCookies);
  }

  const partnerPdfMatch = pathname.match(/^\/api\/partner\/records\/([^/]+)\/pdf$/);
  if (partnerPdfMatch && method === "GET") {
    if (user.role !== "partner") {
      return jsonRes({ error: "Partner account required" }, 403, setCookies);
    }
    const grantId = decodeURIComponent(partnerPdfMatch[1]);
    const granted = await repo.listPartnerGrantedData(user.id, user.email);
    const item = granted.find((g) => g.grant.id === grantId);
    if (!item) {
      return jsonRes(
        { error: "Grant not found, expired, or revoked by the farmer" },
        403,
        setCookies
      );
    }
    const record = buildVerifiedProductionRecord({
      farmer: item.farmer,
      plots: item.plots,
      harvests: item.harvests,
      activities: item.activities,
      scopes: item.grant.scopes,
      grant: item.grant,
    });
    await repo.addConsentAuditLog({
      owner_id: item.grant.owner_id,
      grant_id: item.grant.id,
      farmer_id: item.farmer.id,
      actor_id: user.id,
      actor_email: user.email,
      action: "pdf_download",
      scopes_accessed: item.grant.scopes,
      channel: "pdf",
      note: "Partner downloaded signed PDF",
    });
    const pdf = buildFarmerProductionRecordPdf(record);
    const headers = new Headers({
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="soily-partner-${grantId.slice(0, 8)}.pdf"`,
    });
    for (const c of setCookies) headers.append("Set-Cookie", c);
    return new Response(new Uint8Array(pdf), { status: 200, headers });
  }

  // Enforce strict read-only partner account isolation: partners cannot access farmer/agent/write routes
  if (user.role === "partner") {
    return jsonRes(
      { error: "Read-only partner account: access is strictly limited to granted records" },
      403,
      setCookies
    );
  }

  if (pathname === "/api/consent-grants") {
    if (method === "GET") {
      const farmerId = url.searchParams.get("farmer_id") || undefined;
      const [grants, audit_logs, farmers] = await Promise.all([
        repo.listConsentGrants(user.id, farmerId),
        repo.listConsentAuditLogs(user.id),
        repo.listFarmers(user.id),
      ]);
      const enriched = grants.map((g) => ({
        ...g,
        share_token: signShareLinkToken({ grantId: g.id, expiresAt: g.expires_at }),
      }));
      return jsonRes({ grants: enriched, audit_logs, farmers }, 200, setCookies);
    }
    if (method === "POST") {
      const parsed = CreateConsentGrantSchema.safeParse(await req.json().catch(() => ({})));
      if (!parsed.success) {
        return jsonRes(
          { error: parsed.error.issues[0]?.message || "Invalid consent grant" },
          400,
          setCookies
        );
      }
      const expiresAt = new Date(
        Date.now() + parsed.data.duration_days * 24 * 60 * 60 * 1000
      ).toISOString();
      try {
        const grant = await repo.createConsentGrant(user.id, {
          farmer_id: parsed.data.farmer_id,
          partner_email: parsed.data.partner_email,
          partner_name: parsed.data.partner_name,
          partner_kind: parsed.data.partner_kind,
          scopes: parsed.data.scopes,
          consent_language: parsed.data.consent_language,
          consent_text: parsed.data.consent_text,
          consent_version: parsed.data.consent_version || "pilot-v1",
          consent_purpose: parsed.data.consent_purpose || "partner_read_only_sharing",
          consent_actor: user.email,
          expires_at: expiresAt,
        });
        await repo.addConsentAuditLog({
          owner_id: user.id,
          grant_id: grant.id,
          farmer_id: grant.farmer_id,
          actor_id: user.id,
          actor_email: user.email,
          action: "grant",
          scopes_accessed: grant.scopes,
          channel: "app",
          note: `Granted to ${grant.partner_name} (${grant.partner_email}) until ${expiresAt.slice(0, 10)}`,
        });
        const share_token = signShareLinkToken({ grantId: grant.id, expiresAt: grant.expires_at });
        const channelAdapter = createPartnerChannelIntegrationAdapter();
        let partner_notice = null;
        if (channelAdapter.descriptor.configured) {
          partner_notice = await channelAdapter.sendPartnerNotice({
            grantId: grant.id,
            farmerId: grant.farmer_id,
            partnerEmail: grant.partner_email,
            summaryText: `Consent granted for ${grant.scopes.join(", ")}`,
          });
        }
        return jsonRes(
          {
            grant: { ...grant, share_token },
            share_token,
            share_path: `/share/${encodeURIComponent(share_token)}`,
            partner_notice,
          },
          201,
          setCookies
        );
      } catch (err) {
        return jsonRes(
          { error: err instanceof Error ? err.message : "Could not create grant" },
          404,
          setCookies
        );
      }
    }
  }

  const revokeGrantMatch = pathname.match(/^\/api\/consent-grants\/([^/]+)\/revoke$/);
  if (revokeGrantMatch && method === "POST") {
    const grantId = decodeURIComponent(revokeGrantMatch[1]);
    const grant = await repo.revokeConsentGrant(user.id, grantId);
    if (!grant) return jsonRes({ error: "Consent grant not found" }, 404, setCookies);
    await repo.addConsentAuditLog({
      owner_id: user.id,
      grant_id: grant.id,
      farmer_id: grant.farmer_id,
      actor_id: user.id,
      actor_email: user.email,
      action: "revoke",
      scopes_accessed: grant.scopes,
      channel: "app",
      note: `Revoked access for ${grant.partner_name} (${grant.partner_email})`,
    });
    return jsonRes({ grant }, 200, setCookies);
  }

  const farmerProdMatch = pathname.match(
    /^\/api\/farmers\/([^/]+)\/production-record(?:\.(pdf))?$/
  );
  if (farmerProdMatch && method === "GET") {
    const farmerId = decodeURIComponent(farmerProdMatch[1]);
    const isPdf = farmerProdMatch[2] === "pdf";
    const scoped = await repo.getFarmerScopedData(user.id, farmerId);
    if (!scoped) return jsonRes({ error: "Farmer not found" }, 404, setCookies);
    const activityLists = await Promise.all(
      scoped.plots.map((p) => repo.listActivities(user.id, p.id))
    );
    const allActivities = activityLists.flat();
    const rawScopes = (url.searchParams.get("scopes") || "")
      .split(",")
      .map((s) => s.trim())
      .filter((s): s is ConsentScope => ConsentScopeSchema.safeParse(s).success);
    const scopes: ConsentScope[] =
      rawScopes.length > 0
        ? rawScopes
        : ["plots_boundaries", "seasons_crops", "yields", "inputs", "harvest_financials"];
    const record = buildVerifiedProductionRecord({
      farmer: scoped.farmer,
      plots: scoped.plots,
      harvests: scoped.harvests,
      activities: allActivities,
      scopes,
    });
    if (isPdf) {
      const pdf = buildFarmerProductionRecordPdf(record);
      const headers = new Headers({
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="soily-record-${farmerId.slice(0, 8)}.pdf"`,
      });
      for (const c of setCookies) headers.append("Set-Cookie", c);
      return new Response(new Uint8Array(pdf), { status: 200, headers });
    }
    return jsonRes(
      { verified: verifyProductionRecordSignature(record), record },
      200,
      setCookies
    );
  }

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

  if (pathname === "/api/learning/evaluation") {
    if (method === "GET") {
      const dataset = await repo.listLearningDataset(user.id);
      const summary = evaluateYieldModels(dataset);
      return jsonRes(summary, 200, setCookies);
    }
    if (method === "POST") {
      const body = (await req.json().catch(() => ({}))) as {
        holdoutPlotIds?: string[];
      };
      const dataset = await repo.listLearningDataset(user.id);
      const summary = evaluateYieldModels(dataset, {
        holdoutPlotIds: Array.isArray(body.holdoutPlotIds) ? body.holdoutPlotIds : undefined,
      });
      return jsonRes(summary, 200, setCookies);
    }
  }

  if (pathname === "/api/learning/model-switch") {
    if (method === "GET") {
      return jsonRes({ active_mode: getModelSwitchMode() }, 200, setCookies);
    }
    if (method === "POST") {
      const parsed = ModelSwitchSchema.safeParse(await req.json().catch(() => ({})));
      if (!parsed.success) {
        return jsonRes({ error: "Invalid model switch mode" }, 400, setCookies);
      }
      const active_mode = setModelSwitchMode(parsed.data.mode);
      return jsonRes({ active_mode }, 200, setCookies);
    }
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
      if (parsed.data.org_id) {
        const orgMem = await repo.getOrgMembership(user.id, parsed.data.org_id);
        if (!orgMem || orgMem.role === "member") {
          return jsonRes(
            { error: "Not authorized to assign farmers to this organization" },
            403,
            setCookies
          );
        }
      }
      const farmer = await repo.createFarmer(user.id, {
        name: parsed.data.name,
        village_or_woreda: parsed.data.village_or_woreda,
        consent_at: new Date().toISOString(),
        org_id: parsed.data.org_id ?? null,
        org_consent_at:
          parsed.data.org_id && parsed.data.org_consent === true
            ? new Date().toISOString()
            : null,
      });
      return jsonRes({ farmer }, 201, setCookies);
    }
  }

  // Organization & Performance Analytics routes
  if (pathname === "/api/orgs") {
    if (method === "GET") {
      const organizations = await repo.listOrganizations(user.id);
      return jsonRes({ organizations }, 200, setCookies);
    }
    if (method === "POST") {
      const parsed = CreateOrgSchema.safeParse(await req.json().catch(() => ({})));
      if (!parsed.success) {
        return jsonRes(
          { error: parsed.error.issues[0]?.message || "Invalid organization" },
          400,
          setCookies
        );
      }
      const organization = await repo.createOrganization(user.id, parsed.data);
      return jsonRes({ organization }, 201, setCookies);
    }
  }

  const orgMatch = pathname.match(
    /^\/api\/orgs\/([^/]+)\/(members|dashboard|report\.csv|report\.pdf)$/
  );
  if (orgMatch) {
    const orgId = decodeURIComponent(orgMatch[1]);
    const sub = orgMatch[2];

    if (sub === "members") {
      if (method === "GET") {
        const membership = await repo.getOrgMembership(user.id, orgId);
        if (!membership) return jsonRes({ error: "Not found" }, 404, setCookies);
        const members = await repo.listOrgMembers(user.id, orgId);
        return jsonRes({ members, my_role: membership.role }, 200, setCookies);
      }
      if (method === "POST") {
        const parsed = AddOrgMemberSchema.safeParse(await req.json().catch(() => ({})));
        if (!parsed.success) {
          return jsonRes(
            { error: parsed.error.issues[0]?.message || "Invalid member payload" },
            400,
            setCookies
          );
        }
        try {
          const member = await repo.addOrgMemberByEmail(
            user.id,
            orgId,
            parsed.data.email,
            parsed.data.role
          );
          return jsonRes({ member }, 201, setCookies);
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Could not add member";
          return jsonRes(
            { error: msg },
            msg.includes("Only organization admins") ? 403 : 404,
            setCookies
          );
        }
      }
    }

    if (method === "GET" && (sub === "dashboard" || sub === "report.csv" || sub === "report.pdf")) {
      const scoped = await repo.getOrgScopedData(user.id, orgId);
      if (!scoped) return jsonRes({ error: "Organization not found" }, 404, setCookies);

      const seasonParam = url.searchParams.get("season");
      const yearParam = url.searchParams.get("year");
      const seasonFilter: Season | "ALL" =
        seasonParam === "Meher" || seasonParam === "Belg" ? seasonParam : "ALL";
      const yearFilter: number | "ALL" =
        yearParam && /^\d{4}$/.test(yearParam) ? Number(yearParam) : "ALL";

      const dashboard = computeOrgDashboard({
        organization: scoped.organization,
        myRole: scoped.myRole,
        plots: scoped.plots,
        harvests: scoped.harvests,
        season: seasonFilter,
        year: yearFilter,
      });

      if (sub === "dashboard") {
        return jsonRes({ dashboard, plots: scoped.plots }, 200, setCookies);
      }
      if (sub === "report.csv") {
        const csv = buildOrgReportCsv(dashboard);
        const headers = new Headers({
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="soily-org-${orgId.slice(0, 8)}.csv"`,
        });
        for (const c of setCookies) headers.append("Set-Cookie", c);
        return new Response(csv, { status: 200, headers });
      }
      if (sub === "report.pdf") {
        const pdf = buildOrgReportPdf(dashboard);
        const headers = new Headers({
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="soily-org-${orgId.slice(0, 8)}.pdf"`,
        });
        for (const c of setCookies) headers.append("Set-Cookie", c);
        return new Response(new Uint8Array(pdf), { status: 200, headers });
      }
    }
  }

  const farmerSubMatch = pathname.match(
    /^\/api\/farmers\/([^/]+)\/(summary|report\.csv|report\.pdf)$/
  );
  if (farmerSubMatch && method === "GET") {
    const farmerId = decodeURIComponent(farmerSubMatch[1]);
    const sub = farmerSubMatch[2];
    const scoped = await repo.getFarmerScopedData(user.id, farmerId);
    if (!scoped) return jsonRes({ error: "Farmer not found" }, 404, setCookies);

    const season_comparison = buildSeasonOverSeasonComparison(scoped.plots, scoped.harvests);
    if (sub === "summary") {
      return jsonRes(
        {
          farmer: scoped.farmer,
          plots: scoped.plots,
          harvests: scoped.harvests,
          season_comparison,
        },
        200,
        setCookies
      );
    }
    if (sub === "report.csv") {
      const csv = buildFarmerReportCsv(scoped.farmer, scoped.plots, season_comparison);
      const headers = new Headers({
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="soily-farmer-${farmerId.slice(0, 8)}.csv"`,
      });
      for (const c of setCookies) headers.append("Set-Cookie", c);
      return new Response(csv, { status: 200, headers });
    }
    if (sub === "report.pdf") {
      const pdf = buildFarmerReportPdf(scoped.farmer, scoped.plots, season_comparison);
      const headers = new Headers({
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="soily-farmer-${farmerId.slice(0, 8)}.pdf"`,
      });
      for (const c of setCookies) headers.append("Set-Cookie", c);
      return new Response(new Uint8Array(pdf), { status: 200, headers });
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
    const uploadIdemKey = (
      req.headers.get("x-idempotency-key") ||
      url.searchParams.get("client_upload_id") ||
      (typeof formData.get("client_upload_id") === "string"
        ? String(formData.get("client_upload_id"))
        : "")
    ).trim();

    if (uploadIdemKey) {
      const existingPath = await repo.findIdempotentResource(
        user.id,
        "media_upload",
        uploadIdemKey
      );
      if (existingPath) {
        const existingFile = await repo.readPrivateFile(user.id, existingPath);
        if (existingFile) {
          return jsonRes({ storage_path: existingPath, deduplicated: true }, 200, setCookies);
        }
      }
    }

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
    if (uploadIdemKey) {
      await repo.saveIdempotentResource(user.id, "media_upload", uploadIdemKey, storage_path);
    }
    return jsonRes({ storage_path, deduplicated: false }, 201, setCookies);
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
      const idempotencyKey =
        parsed.data.client_draft_id || req.headers.get("x-idempotency-key")?.trim() || "";

      if (parsed.data.new_farmer?.org_id) {
        const orgMem = await repo.getOrgMembership(user.id, parsed.data.new_farmer.org_id);
        if (!orgMem || orgMem.role === "member") {
          return jsonRes(
            { error: "Not authorized to assign plots to this organization" },
            403,
            setCookies
          );
        }
      }

      const nowIso = new Date().toISOString();
      const nf = parsed.data.new_farmer;
      const hasOrgConsent = Boolean(nf?.org_id && nf.org_consent === true);

      try {
        const { plot, deduplicated } = await repo.createPlotAtomic(user.id, {
          ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
          ...(parsed.data.farmer_id ? { farmer_id: parsed.data.farmer_id } : {}),
          ...(nf
            ? {
                new_farmer: {
                  name: nf.name,
                  village_or_woreda: nf.village_or_woreda,
                  consent_at: nowIso,
                  consent_version: nf.consent_version || "pilot-v1",
                  consent_purpose: nf.consent_purpose || "plot_advisory_and_record_keeping",
                  consent_actor: user.email,
                  org_id: nf.org_id ?? null,
                  org_consent_at: hasOrgConsent ? nowIso : null,
                  org_consent_version: hasOrgConsent ? nf.org_consent_version || "pilot-v1" : null,
                  org_consent_purpose: hasOrgConsent
                    ? nf.org_consent_purpose || "cooperative_plot_monitoring"
                    : null,
                  org_consent_actor: hasOrgConsent ? user.email : null,
                },
              }
            : {}),
          name: parsed.data.name,
          geometry: parsed.data.geometry,
          area_ha: parsed.data.area_ha,
          last_crop: parsed.data.last_crop,
          inputs_used: parsed.data.inputs_used,
          problems: parsed.data.problems,
          ...(parsed.data.photo_storage_path
            ? { photo_storage_path: parsed.data.photo_storage_path }
            : {}),
          ...(parsed.data.voice_answers ? { voice_answers: parsed.data.voice_answers } : {}),
        });
        return jsonRes({ plot, deduplicated }, deduplicated ? 200 : 201, setCookies);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Could not create plot";
        const status = msg.includes("Farmer not found") || msg.includes("Missing farmer") ? 400 : 500;
        return jsonRes({ error: msg }, status, setCookies);
      }
    }
  }

  // /api/plots/:id[/subroute]
  const plotMatch = pathname.match(
    /^\/api\/plots\/([^/]+)(?:\/(snapshot|plan|explain|harvest|events|feedback|activities|watch|calibration|predictions))?$/
  );
  if (plotMatch) {
    const plotId = decodeURIComponent(plotMatch[1]);
    const sub = plotMatch[2];
    const plot = await repo.getPlot(user.id, plotId);
    if (!plot) return jsonRes({ error: "Plot not found" }, 404, setCookies);

    if (!sub && method === "GET") {
      const langParam = url.searchParams.get("lang");
      const reqLang: Language = langParam === "am" || langParam === "om" ? langParam : "en";
      const [
        snapshot,
        plan,
        harvests,
        media,
        messages,
        events,
        feedback,
        activities,
        indicators,
        channel_links,
        calibrations,
        predictions,
      ] = await Promise.all([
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
        repo.listSoilCalibrations(user.id, plotId),
        repo.listPredictionLogs(user.id, plotId),
      ]);
      const harvest_summary = summarizePlotHarvests(plot, harvests);
      const season_comparison = buildSeasonOverSeasonComparison([plot], harvests);
      const this_week = getThisWeekSummary({ plot, activities, plan, language: reqLang });
      return jsonRes(
        {
          plot,
          snapshot,
          plan,
          harvests,
          harvest_summary,
          season_comparison,
          media,
          messages,
          events,
          feedback,
          activities,
          indicators,
          this_week,
          channel_links,
          calibrations,
          predictions,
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
      if (parsed.data.org_id) {
        const orgMem = await repo.getOrgMembership(user.id, parsed.data.org_id);
        if (!orgMem || orgMem.role === "member") {
          return jsonRes(
            { error: "Not authorized to assign plot to this organization" },
            403,
            setCookies
          );
        }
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
      const [
        snapshot,
        harvests,
        pastPlans,
        indicators,
        activities,
        calibrations,
        dataset,
        farmerScoped,
      ] = await Promise.all([
        repo.getLatestSnapshot(user.id, plotId),
        repo.listHarvests(user.id, plotId),
        repo.listPlans(user.id, plotId),
        repo.listIndicators(user.id, plotId),
        repo.listActivities(user.id, plotId),
        repo.listSoilCalibrations(user.id, plotId),
        repo.listLearningDataset(user.id),
        repo.getFarmerScopedData(user.id, plot.farmer_id),
      ]);
      const generated = generateSeasonPlan({
        plot,
        snapshot,
        season: parsed.data.season,
        year: parsed.data.year,
        language: parsed.data.language,
        harvests,
        pastPlans,
      });
      const yieldResult = selectActiveYieldEstimate({
        crop: generated.crop,
        plot,
        snapshot,
        indicator: indicators[0] ?? null,
        activities,
        calibrations,
        dataset,
      });
      // Safety invariant (AGR-01): Never attach numeric yield or profit estimates
      // when active agronomy rules are unvalidated (validated === false / sample mode).
      let activeYieldEstimate = null;
      let activeProfitEstimate = null;
      if (generated.validated) {
        const farmerPlots = farmerScoped?.plots ?? [plot];
        const plotsById = new Map(farmerPlots.map((p) => [p.id, p]));
        activeYieldEstimate = yieldResult.estimate;
        activeProfitEstimate = estimateFarmerProfit({
          plot,
          yieldEstimate: yieldResult.estimate,
          farmerHarvests: farmerScoped?.harvests ?? harvests,
          plotsById,
        });
      }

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
        yield_estimate: activeYieldEstimate,
        profit_estimate: activeProfitEstimate,
        history_summary: generated.history_summary,
      });

      const prediction =
        generated.validated && activeYieldEstimate && activeProfitEstimate
          ? await repo.addPredictionLog(user.id, {
              plot_id: plotId,
              plan_id: plan.id,
              season: plan.season,
              year: plan.year,
              crop: plan.crop,
              model_version: activeYieldEstimate.model_version,
              is_baseline: activeYieldEstimate.is_baseline,
              yield_range_q: activeYieldEstimate.yield_range_q,
              profit_range_etb: activeProfitEstimate.profit_range_etb,
              confidence: activeYieldEstimate.confidence,
              reasons: activeYieldEstimate.reasons,
              estimated_at: activeYieldEstimate.estimated_at,
              actual_harvest_id: null,
              actual_yield_q: null,
            })
          : null;
      return jsonRes(
        {
          plan,
          prediction,
          yield_evaluation: yieldResult.evaluation,
          yield_withheld_reason: generated.validated ? null : "rules_unvalidated_sample_mode",
        },
        201,
        setCookies
      );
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
        const idempotencyKey =
          parsed.data.client_draft_id || req.headers.get("x-idempotency-key")?.trim() || "";
        const { harvest, deduplicated } = await repo.addHarvestAtomic(user.id, {
          ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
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
        return jsonRes({ harvest, harvest_summary, deduplicated }, deduplicated ? 200 : 201, setCookies);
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

    if (sub === "calibration") {
      if (method === "GET") {
        const calibrations = await repo.listSoilCalibrations(user.id, plotId);
        return jsonRes({ calibrations }, 200, setCookies);
      }
      if (method === "POST") {
        const parsed = SoilCalibrationCreateSchema.safeParse(await req.json().catch(() => ({})));
        if (!parsed.success) {
          return jsonRes(
            { error: parsed.error.issues[0]?.message || "Invalid soil calibration" },
            400,
            setCookies
          );
        }
        const snapshot = await repo.getLatestSnapshot(user.id, plotId);
        const payload = buildSoilCalibrationRecord({
          plotId,
          snapshot,
          input: parsed.data,
        });
        const calibration = await repo.addSoilCalibration(user.id, payload);
        return jsonRes({ calibration }, 201, setCookies);
      }
    }

    if (sub === "predictions" && method === "GET") {
      const predictions = await repo.listPredictionLogs(user.id, plotId);
      return jsonRes({ predictions }, 200, setCookies);
    }
  }

  return jsonRes({ error: "Not found" }, 404, setCookies);
}
