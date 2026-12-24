import fs from "fs";
import path from "path";
import { z } from "zod";
import { deliverAlertToPlotChannels } from "../channels/channel-service";
import type { DataRepository } from "../data/repository";
import { getGeometryCentroid } from "../geo";
import { checkAndConsumeQuota } from "../limits/usage-caps";
import {
  createMessagingProvider,
  createSatelliteProvider,
  createSpeechProvider,
  createWeatherProvider,
} from "../providers";
import type { SatelliteCueSummary } from "../providers/satellite/types";
import type { WeatherForecastSummary } from "../providers/weather/types";
import type {
  Language,
  Plot,
  PlotEvent,
  PlotIndicator,
  WatchAlertType,
} from "../types";
import { getThisWeekSummary } from "./calendar-engine";

const LocalizedStringSchema = z.object({
  en: z.string().min(1),
  am: z.string().min(1),
  om: z.string().min(1),
});

const AlertRuleSchema = z.object({
  rule_id: z.string().min(1),
  alert_type: z.enum(["dry_spell", "heavy_rain", "vegetation_drop"]),
  status: z.string().min(1),
  severity: z.enum(["info", "warning", "action"]).default("warning"),
  condition: z.enum(["dry_spell", "heavy_rain", "vegetation_drop_vs_peers"]),
  rain_7d_max_mm: z.number().optional(),
  min_dry_days: z.number().int().optional(),
  rain_7d_min_mm: z.number().optional(),
  daily_rain_min_mm: z.number().optional(),
  ndvi_drop_threshold: z.number().optional(),
  cooldown_days: z.number().int().positive().default(3),
  title: LocalizedStringSchema,
  message_template: LocalizedStringSchema,
});

export const AlertRulesFileSchema = z
  .object({
    rules_version: z.string().min(1),
    validated: z.boolean(),
    source_system: z.string().default("SAMPLE"),
    source_note: z.string().optional(),
    limits: z.object({
      max_alerts_per_plot_per_day: z.number().int().positive().default(2),
      max_alerts_per_plot_per_week: z.number().int().positive().default(3),
    }),
    rules: z.array(AlertRuleSchema).min(1),
  })
  .superRefine((data, ctx) => {
    if (data.validated && data.source_system.trim().toUpperCase() === "SAMPLE") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["source_system"],
        message: "Validated alert rules cannot use source_system='SAMPLE'.",
      });
    }
    if (data.validated && /sample/i.test(data.rules_version)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rules_version"],
        message: "Validated alert rules cannot contain 'sample' in rules_version.",
      });
    }
    data.rules.forEach((r, idx) => {
      if (data.validated && r.status.trim().toUpperCase() === "SAMPLE") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["rules", idx, "status"],
          message: `Alert rule ${r.rule_id} still has status='SAMPLE' while validated=true.`,
        });
      }
    });
  });

export type AlertRulesFile = z.infer<typeof AlertRulesFileSchema>;

function resolveAlertRulesPath(customPath?: string): string {
  if (customPath) return customPath;
  const envPath = process.env.SOILY_ALERT_RULES_PATH;
  if (envPath && envPath.trim()) {
    const resolved = path.isAbsolute(envPath)
      ? envPath
      : path.resolve(process.cwd(), envPath.trim());
    if (!fs.existsSync(resolved)) {
      throw new Error(`Configured alert rules not found at ${resolved}`);
    }
    return resolved;
  }
  const fromCwd = path.join(process.cwd(), "data", "alert_rules.json");
  if (fs.existsSync(fromCwd)) return fromCwd;
  return path.resolve(__dirname, "..", "..", "data", "alert_rules.json");
}

export function loadAlertRules(customPath?: string): AlertRulesFile {
  const filePath = resolveAlertRulesPath(customPath);
  const raw = fs.readFileSync(filePath, "utf-8");
  const json = JSON.parse(raw) as unknown;
  return AlertRulesFileSchema.parse(json);
}

export function assertValidAlertRules(customPath?: string): AlertRulesFile {
  return loadAlertRules(customPath);
}

function interpolate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key) =>
    vars[key] !== undefined ? String(vars[key]) : "unknown"
  );
}

function daysDiff(earlierDateStr: string, laterDateStr: string): number {
  const a = Date.parse(`${earlierDateStr.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${laterDateStr.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 999;
  return Math.floor((b - a) / 86_400_000);
}

export interface WatchDayInput {
  observedDate: string;
  weather?: Partial<WeatherForecastSummary>;
  satellite?: Partial<SatelliteCueSummary>;
  peerMedianNdvi?: number | null;
}

export interface WatchRunResult {
  indicator: PlotIndicator;
  alertsCreated: PlotEvent[];
  suppressed: Array<{ alert_type: WatchAlertType; reason: string }>;
}

export async function runDailyWatchForPlot(params: {
  repo: DataRepository;
  ownerId: string;
  plot: Plot;
  language?: Language;
  dayInput?: WatchDayInput;
  alertRulesPath?: string;
  calendarPath?: string;
}): Promise<WatchRunResult> {
  const { repo, ownerId, plot, language = "en", dayInput, alertRulesPath, calendarPath } = params;
  const observedDate = dayInput?.observedDate || new Date().toISOString().slice(0, 10);
  const alertRules = loadAlertRules(alertRulesPath);

  const [activities, plan, existingEvents] = await Promise.all([
    repo.listActivities(ownerId, plot.id),
    repo.getLatestPlan(ownerId, plot.id),
    repo.listPlotEvents(ownerId, plot.id),
  ]);

  const thisWeek = getThisWeekSummary({
    plot,
    activities,
    plan,
    observedDate,
    language,
    calendarPath,
  });

  const { lat, lon } = getGeometryCentroid(plot.geometry);
  const baseWeather = await createWeatherProvider().getForecast(lat, lon, observedDate);
  const weather: WeatherForecastSummary = {
    ...baseWeather,
    ...(dayInput?.weather || {}),
    observed_date: observedDate,
  };

  const baseSatellite = await createSatelliteProvider().getVegetationCue(lat, lon, observedDate);
  const satellite: SatelliteCueSummary = {
    ...baseSatellite,
    ...(dayInput?.satellite || {}),
    observed_date: observedDate,
  };

  const stageMidNdvi =
    Math.round(
      ((thisWeek.normal_ndvi_range[0] + thisWeek.normal_ndvi_range[1]) / 2) * 100
    ) / 100;
  const peerMedianNdvi =
    dayInput?.peerMedianNdvi !== undefined ? dayInput.peerMedianNdvi : stageMidNdvi;

  // Compare weather against crop stage normal
  let rainStatus: PlotIndicator["rain_status"] = "normal";
  if (weather.past_7d_rain_mm < thisWeek.normal_rain_7d_mm_range[0]) {
    rainStatus = "low";
  } else if (weather.past_7d_rain_mm > thisWeek.normal_rain_7d_mm_range[1]) {
    rainStatus = "high";
  }

  // Missing or cloudy satellite data MUST show "no_data", never a guess.
  let vegStatus: PlotIndicator["vegetation_status"] = "no_data";
  let plotMidNdvi: number | null = null;
  if (satellite.status === "ok" && satellite.ndvi_range) {
    plotMidNdvi =
      Math.round(((satellite.ndvi_range[0] + satellite.ndvi_range[1]) / 2) * 1000) / 1000;
    if (peerMedianNdvi !== null && plotMidNdvi < peerMedianNdvi - 0.08) {
      vegStatus = "below_normal";
    } else if (peerMedianNdvi !== null && plotMidNdvi > peerMedianNdvi + 0.08) {
      vegStatus = "above_normal";
    } else {
      vegStatus = "normal";
    }
  }

  const indicator = await repo.upsertIndicator(ownerId, {
    plot_id: plot.id,
    observed_date: observedDate,
    crop: thisWeek.crop,
    crop_stage_id: thisWeek.crop_stage_id,
    days_after_planting: thisWeek.days_after_planting,
    rain_7d_mm: weather.past_7d_rain_mm,
    rain_status: rainStatus,
    weather_confidence: weather.confidence,
    ndvi_range: satellite.status === "ok" ? satellite.ndvi_range : null,
    peer_median_ndvi: satellite.status === "ok" ? peerMedianNdvi : null,
    vegetation_status: vegStatus,
    satellite_confidence: satellite.confidence,
    raw_data: {
      weather_source: weather.source,
      weather_licence: weather.licence.dataset,
      max_daily_rain_mm: weather.max_daily_rain_mm,
      dry_days_streak: weather.dry_days_streak,
      next_7d_rain_mm_range: weather.next_7d_rain_mm_range,
      satellite_source: satellite.source,
      satellite_status: satellite.status,
      no_data_reason: satellite.no_data_reason,
      cloud_cover_pct: satellite.cloud_cover_pct,
    },
  });

  const muted = new Set<WatchAlertType>(plot.muted_alert_types || []);
  const watchEvents = existingEvents.filter((e) =>
    ["dry_spell", "heavy_rain", "vegetation_drop"].includes(e.event_type)
  );
  const dayCount = watchEvents.filter(
    (e) => String(e.payload?.observed_date || e.created_at.slice(0, 10)) === observedDate
  ).length;
  const weekCount = watchEvents.filter((e) => {
    const d = String(e.payload?.observed_date || e.created_at.slice(0, 10));
    const diff = daysDiff(d, observedDate);
    return diff >= 0 && diff < 7;
  }).length;

  let alertsToday = dayCount;
  let alertsThisWeek = weekCount;
  const alertsCreated: PlotEvent[] = [];
  const suppressed: Array<{ alert_type: WatchAlertType; reason: string }> = [];

  for (const rule of alertRules.rules) {
    let triggered = false;
    let ndviDiff = 0;

    if (rule.condition === "dry_spell") {
      const maxRain = Math.min(
        rule.rain_7d_max_mm ?? 10,
        thisWeek.normal_rain_7d_mm_range[0]
      );
      if (
        weather.past_7d_rain_mm <= maxRain &&
        weather.dry_days_streak >= (rule.min_dry_days ?? 4)
      ) {
        triggered = true;
      }
    } else if (rule.condition === "heavy_rain") {
      if (
        weather.past_7d_rain_mm >= (rule.rain_7d_min_mm ?? 85) ||
        weather.max_daily_rain_mm >= (rule.daily_rain_min_mm ?? 35)
      ) {
        triggered = true;
      }
    } else if (rule.condition === "vegetation_drop_vs_peers") {
      if (satellite.status === "ok" && plotMidNdvi !== null && peerMedianNdvi !== null) {
        ndviDiff = Math.round((peerMedianNdvi - plotMidNdvi) * 100) / 100;
        if (ndviDiff >= (rule.ndvi_drop_threshold ?? 0.12)) {
          triggered = true;
        }
      }
    }

    if (!triggered) continue;

    if (muted.has(rule.alert_type)) {
      suppressed.push({ alert_type: rule.alert_type, reason: "muted_by_user" });
      continue;
    }

    if (alertsToday >= alertRules.limits.max_alerts_per_plot_per_day) {
      suppressed.push({ alert_type: rule.alert_type, reason: "daily_plot_limit" });
      continue;
    }

    if (alertsThisWeek >= alertRules.limits.max_alerts_per_plot_per_week) {
      suppressed.push({ alert_type: rule.alert_type, reason: "weekly_plot_limit" });
      continue;
    }

    const recentSameType = watchEvents.find((e) => {
      if (e.event_type !== rule.alert_type) return false;
      const prevDate = String(e.payload?.observed_date || e.created_at.slice(0, 10));
      const diff = daysDiff(prevDate, observedDate);
      return diff >= 0 && diff < rule.cooldown_days;
    });
    if (recentSameType) {
      suppressed.push({ alert_type: rule.alert_type, reason: "cooldown_dedupe" });
      continue;
    }

    const title = (rule.title as Record<string, string>)[language] || rule.title.en;
    const message = interpolate(
      (rule.message_template as Record<string, string>)[language] || rule.message_template.en,
      {
        plot_name: plot.name,
        stage_label: thisWeek.stage_label,
        rain_7d_mm: weather.past_7d_rain_mm,
        max_daily_rain_mm: weather.max_daily_rain_mm,
        dry_days: weather.dry_days_streak,
        normal_rain_range: `${thisWeek.normal_rain_7d_mm_range[0]}-${thisWeek.normal_rain_7d_mm_range[1]}`,
        ndvi_range: satellite.ndvi_range
          ? `${satellite.ndvi_range[0]}-${satellite.ndvi_range[1]}`
          : "no data",
        peer_ndvi: peerMedianNdvi ?? "unknown",
        ndvi_diff: ndviDiff,
        sat_conf: satellite.confidence,
      }
    );

    // Synthesize short voice alert in farmer's language (respecting speech caps)
    let voiceAudioPath: string | null = null;
    const speech = createSpeechProvider();
    if (speech.isConfigured() && checkAndConsumeQuota("speech", ownerId).allowed) {
      try {
        const tts = await speech.synthesize(message, language);
        voiceAudioPath = await repo.savePrivateFile(
          ownerId,
          `watch-${rule.alert_type}-${observedDate}.wav`,
          tts.audio,
          tts.mimeType
        );
      } catch {
        voiceAudioPath = null;
      }
    }

    // Dispatch via messaging provider (push / in-app)
    const msgResult = await createMessagingProvider().send({
      recipient: ownerId,
      body: `${title}: ${message}`,
      language,
      channel: "push",
    });

    const event = await repo.addPlotEvent(ownerId, {
      plot_id: plot.id,
      event_type: rule.alert_type,
      title,
      message,
      source: "watch",
      payload: {
        rule_id: rule.rule_id,
        severity: rule.severity,
        validated: alertRules.validated,
        observed_date: observedDate,
        crop: thisWeek.crop,
        crop_stage_id: thisWeek.crop_stage_id,
        stage_label: thisWeek.stage_label,
        rain_7d_mm: weather.past_7d_rain_mm,
        max_daily_rain_mm: weather.max_daily_rain_mm,
        dry_days_streak: weather.dry_days_streak,
        normal_rain_7d_mm_range: thisWeek.normal_rain_7d_mm_range,
        weather_confidence: weather.confidence,
        ndvi_range: satellite.ndvi_range,
        peer_median_ndvi: peerMedianNdvi,
        ndvi_diff: ndviDiff,
        satellite_status: satellite.status,
        satellite_confidence: satellite.confidence,
        voice_audio_path: voiceAudioPath,
        delivered_channels: ["in_app", msgResult.status === "sent" ? "push" : "queued"],
      },
    });

    watchEvents.unshift(event);
    alertsCreated.push(event);
    alertsToday += 1;
    alertsThisWeek += 1;

    // Fan out Watch alert to opted-in Telegram/SMS/IVR channel links on this plot
    await deliverAlertToPlotChannels({
      repo,
      ownerId,
      plot,
      alert: event,
      language,
    });
  }

  return { indicator, alertsCreated, suppressed };
}

export async function replayWeekForPlot(params: {
  repo: DataRepository;
  ownerId: string;
  plot: Plot;
  language?: Language;
  days: WatchDayInput[];
  alertRulesPath?: string;
  calendarPath?: string;
}): Promise<{
  indicators: PlotIndicator[];
  alertsCreated: PlotEvent[];
  suppressed: Array<{ observedDate: string; alert_type: WatchAlertType; reason: string }>;
}> {
  const indicators: PlotIndicator[] = [];
  const alertsCreated: PlotEvent[] = [];
  const suppressed: Array<{
    observedDate: string;
    alert_type: WatchAlertType;
    reason: string;
  }> = [];

  for (const day of params.days) {
    const res = await runDailyWatchForPlot({
      repo: params.repo,
      ownerId: params.ownerId,
      plot: params.plot,
      language: params.language,
      dayInput: day,
      alertRulesPath: params.alertRulesPath,
      calendarPath: params.calendarPath,
    });
    indicators.push(res.indicator);
    alertsCreated.push(...res.alertsCreated);
    for (const s of res.suppressed) {
      suppressed.push({ observedDate: day.observedDate, ...s });
    }
  }

  return { indicators, alertsCreated, suppressed };
}
