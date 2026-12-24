import { z } from "zod";

export type Role = "farmer" | "agent" | "partner";
export type Language = "en" | "am" | "om" | (string & {});
export type Confidence = "low" | "medium" | "high";
export type Season = "Meher" | "Belg";
export type CropId = "wheat" | "maize" | "tef" | "sorghum";

export type PartnerKind = "lender" | "insurer" | "agronomy_partner" | "other";
export type ConsentScope =
  | "plots_boundaries"
  | "seasons_crops"
  | "yields"
  | "inputs"
  | "harvest_financials";
export type ConsentAuditAction = "grant" | "revoke" | "view" | "pdf_download" | "link_access";

export interface ConsentGrant {
  id: string;
  owner_id: string;
  farmer_id: string;
  farmer_name?: string;
  partner_user_id: string | null;
  partner_email: string;
  partner_name: string;
  partner_kind: PartnerKind;
  scopes: ConsentScope[];
  consent_language: Language;
  consent_text: string;
  consent_version?: string;
  consent_purpose?: string;
  consent_actor?: string;
  granted_at: string;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
}

export interface ConsentAuditLog {
  id: string;
  owner_id: string;
  grant_id: string;
  farmer_id: string;
  actor_id: string | null;
  actor_email: string;
  action: ConsentAuditAction;
  scopes_accessed: ConsentScope[];
  channel: string;
  note: string;
  created_at: string;
}

export interface VerifiedProductionPlotRecord {
  plot_id: string;
  name: string;
  area_ha: number;
  geometry?: PlotGeometry;
  seasons?: Array<{
    season: Season;
    year: number;
    crop: string;
    yield_quintal?: number;
    yield_q_per_ha?: number;
    total_cost_etb?: number;
    price_etb_per_quintal?: number;
    revenue_etb?: number;
  }>;
  inputs?: Array<{
    season?: Season;
    year?: number;
    source: "registration" | "activity";
    summary: string;
    date?: string;
  }>;
}

export interface VerifiedProductionRecord {
  record_id: string;
  grant_id: string | null;
  farmer_id: string;
  farmer_name: string;
  village_or_woreda: string;
  scopes_included: ConsentScope[];
  plots: VerifiedProductionPlotRecord[];
  generated_at: string;
  expires_at: string | null;
  signed_at: string;
  record_hash: string;
  signature_hmac_sha256: string;
}

export interface PartnerIntegrationDescriptor {
  adapter_kind: "agronomy_guidance" | "partner_channel";
  name: string;
  mode: "mock" | "documented_live";
  configured: boolean;
  requires_partner_docs: boolean;
  doc_reference: string;
  note: string;
}

export interface UserProfile {
  id: string;
  email: string;
  role: Role;
  language: Language;
  full_name?: string;
}

export type OrgType = "cooperative" | "union" | "ngo";
export type OrgMemberRole = "admin" | "agent" | "member";

export interface Organization {
  id: string;
  name: string;
  org_type: OrgType;
  region_or_woreda: string;
  created_by: string;
  created_at: string;
}

export interface OrganizationMember {
  id: string;
  org_id: string;
  user_id: string;
  user_email?: string;
  user_name?: string;
  role: OrgMemberRole;
  created_at: string;
}

export interface Farmer {
  id: string;
  owner_id: string;
  name: string;
  village_or_woreda: string;
  consent_at: string;
  consent_version?: string;
  consent_purpose?: string;
  consent_actor?: string;
  org_id?: string | null;
  org_consent_at?: string | null;
  org_consent_version?: string | null;
  org_consent_purpose?: string | null;
  org_consent_actor?: string | null;
  created_at: string;
}

export interface GeoPoint {
  type: "Point";
  coordinates: [number, number];
}

export interface GeoPolygon {
  type: "Polygon";
  coordinates: [number, number][][];
}

export type PlotGeometry = GeoPoint | GeoPolygon;

export type WatchAlertType = "dry_spell" | "heavy_rain" | "vegetation_drop";

export interface Plot {
  id: string;
  owner_id: string;
  farmer_id: string;
  farmer_name?: string;
  village_or_woreda?: string;
  name: string;
  geometry: PlotGeometry;
  area_ha: number;
  last_crop: string;
  inputs_used: string;
  problems: string;
  needs_visit?: boolean;
  needs_visit_note?: string | null;
  needs_visit_at?: string | null;
  muted_alert_types?: WatchAlertType[];
  org_id?: string | null;
  created_at: string;
}

export interface PlotMedia {
  id: string;
  owner_id: string;
  plot_id: string;
  kind: "soil_photo" | "voice_answer";
  question_key?: string;
  storage_path: string;
  transcript?: string;
  created_at: string;
}

export interface SoilPropertyValue {
  value: number | string;
  unit: string;
  uncertainty?: number | string | null;
  confidence: Confidence;
}

export interface PhotoCues {
  indicative: true;
  colour: string;
  surface_condition: string;
  erosion_signs: string;
  confidence: Confidence;
  notes?: string;
}

export interface SoilSnapshot {
  id: string;
  owner_id: string;
  plot_id: string;
  source: string;
  depth: string;
  properties: {
    ph?: SoilPropertyValue;
    organic_carbon?: SoilPropertyValue;
    clay?: SoilPropertyValue;
    sand?: SoilPropertyValue;
    silt?: SoilPropertyValue;
    texture?: SoilPropertyValue;
    nitrogen?: SoilPropertyValue;
    phosphorus?: SoilPropertyValue;
    potassium?: SoilPropertyValue;
    [key: string]: SoilPropertyValue | undefined;
  };
  photo_cues: PhotoCues | null;
  fetched_at: string;
}

export interface FertilizerPackageItem {
  product: string;
  rate_kg_per_ha: number;
  plot_total_kg: number;
  timing: string;
}

export interface PreviousRuleOutcome {
  season: Season;
  year: number;
  crop: string;
  yield_quintal: number;
  yield_q_per_ha: number;
  net_return_etb: number;
  summary: string;
}

export interface PlanRecommendation {
  text: string;
  reason: string;
  rule_id: string;
  status: string;
  fertilizer_package?: FertilizerPackageItem[];
  previous_outcome?: PreviousRuleOutcome | null;
}

export interface YieldEstimate {
  yield_range_q: [number, number];
  yield_range_q_per_ha: [number, number];
  model_version: string;
  is_baseline: boolean;
  estimated_at: string;
  confidence: Confidence;
  reasons: string[];
  gate_reason?: string;
}

export interface ProfitEstimate {
  profit_range_etb: [number, number] | null;
  revenue_range_etb: [number, number] | null;
  cost_range_etb: [number, number] | null;
  history_seasons_count: number;
  model_version: string;
  estimated_at: string;
  confidence: Confidence;
  note: string;
}

export interface PlanHistorySummary {
  last_season_outcome: PreviousRuleOutcome | null;
  tried_rules_count: number;
}

export interface RankedCropOption {
  crop: CropId;
  display_name: string;
  score: number;
  status: string;
  recommendations: PlanRecommendation[];
}

export interface SeasonPlan {
  id: string;
  owner_id: string;
  plot_id: string;
  season: Season;
  year: number;
  crop: CropId;
  ranked_options: RankedCropOption[];
  recommendations: PlanRecommendation[];
  rules_version: string;
  source_system?: string;
  validated: boolean;
  yield_estimate?: YieldEstimate | null;
  profit_estimate?: ProfitEstimate | null;
  history_summary?: PlanHistorySummary | null;
  created_at: string;
}

export interface PredictionLog {
  id: string;
  owner_id: string;
  plot_id: string;
  plan_id: string | null;
  season: Season;
  year: number;
  crop: string;
  model_version: string;
  is_baseline: boolean;
  yield_range_q: [number, number];
  profit_range_etb: [number, number] | null;
  confidence: Confidence;
  reasons: string[];
  estimated_at: string;
  actual_harvest_id: string | null;
  actual_yield_q: number | null;
  created_at: string;
}

export interface SoilCalibrationDelta {
  measured: number;
  provider_estimate: number | null;
  delta: number | null;
  provider_confidence: Confidence | null;
}

export interface SoilCalibration {
  id: string;
  owner_id: string;
  plot_id: string;
  source_type: "lab" | "test_strip";
  measured_at: string;
  ph: number | null;
  organic_carbon: number | null;
  nitrogen: number | null;
  phosphorus: number | null;
  potassium: number | null;
  texture: string | null;
  provider_snapshot_id: string | null;
  comparison_deltas: Record<string, SoilCalibrationDelta>;
  notes: string;
  created_at: string;
}

export interface PlotMessage {
  id: string;
  owner_id: string;
  plot_id: string;
  role: "user" | "assistant";
  text: string;
  language: Language;
  audio_path?: string | null;
  created_at: string;
}

export interface HarvestRecord {
  id: string;
  owner_id: string;
  plot_id: string;
  season: Season;
  year: number;
  crop: string;
  yield_quintal: number;
  total_cost_etb: number;
  price_etb_per_quintal: number;
  estimated_yield_quintal: number | null;
  created_at: string;
}

export interface PlotHarvestCropSummary {
  crop: string;
  seasons_count: number;
  avg_yield_q_per_ha: number;
  avg_net_return_etb: number;
}

export interface PlotHarvestSummary {
  record_count: number;
  latest_crop: string | null;
  latest_harvest: {
    season: Season;
    year: number;
    crop: string;
    yield_quintal: number;
    yield_q_per_ha: number;
    gross_revenue_etb: number;
    net_return_etb: number;
    estimated_yield_quintal: number | null;
    yield_vs_estimate_q: number | null;
  } | null;
  totals: {
    total_yield_q: number;
    total_cost_etb: number;
    total_revenue_etb: number;
    total_net_etb: number;
  };
  averages: {
    avg_yield_q_per_ha: number | null;
    avg_net_return_etb: number | null;
  };
  by_crop: PlotHarvestCropSummary[];
  analytics_only_note: string;
}

export type ActivityType =
  | "planting"
  | "fertilizer"
  | "weeding"
  | "compost"
  | "irrigation"
  | "other";

export interface SeasonActivity {
  id: string;
  owner_id: string;
  plot_id: string;
  season: Season;
  year: number;
  crop: string;
  planting_date: string | null;
  activity_type: ActivityType;
  input_type: string;
  amount: string;
  activity_date: string;
  notes: string;
  voice_path?: string | null;
  created_at: string;
}

export interface PlotIndicator {
  id: string;
  owner_id: string;
  plot_id: string;
  observed_date: string;
  crop: string;
  crop_stage_id: string;
  days_after_planting: number | null;
  rain_7d_mm: number | null;
  rain_status: "low" | "normal" | "high" | "no_data";
  weather_confidence: Confidence;
  ndvi_range: [number, number] | null;
  peer_median_ndvi: number | null;
  vegetation_status: "below_normal" | "normal" | "above_normal" | "no_data";
  satellite_confidence: Confidence;
  raw_data: Record<string, unknown>;
  created_at: string;
}

export interface ThisWeekSummary {
  crop: CropId;
  crop_stage_id: string;
  stage_label: string;
  days_after_planting: number | null;
  planting_date: string | null;
  next_action: string;
  normal_rain_7d_mm_range: [number, number];
  normal_ndvi_range: [number, number];
  validated: boolean;
  calendar_version: string;
  source_system: string;
  has_planting_date: boolean;
}

export type ChannelKind = "telegram" | "sms" | "ivr";
export type ChannelLinkStatus = "pending" | "opted_in" | "opted_out";

export interface ChannelLink {
  id: string;
  owner_id: string;
  farmer_id: string;
  plot_id: string;
  channel: ChannelKind;
  phone_e164: string;
  external_user_id: string | null;
  language: Language;
  status: ChannelLinkStatus;
  opted_in_at: string | null;
  opted_out_at: string | null;
  created_at: string;
}

export type HarvestSessionStep =
  | "idle"
  | "awaiting_yield"
  | "confirm_yield"
  | "awaiting_cost"
  | "confirm_cost"
  | "awaiting_price"
  | "confirm_price";

export interface ChannelSession {
  id: string;
  owner_id: string;
  channel_link_id: string;
  plot_id: string;
  step: HarvestSessionStep;
  pending_value: number | null;
  draft_data: {
    crop?: string;
    season?: Season;
    year?: number;
    yield_quintal?: number;
    total_cost_etb?: number;
    price_etb_per_quintal?: number;
  };
  updated_at: string;
}

export interface ChannelLog {
  id: string;
  owner_id: string;
  plot_id: string;
  channel: ChannelKind;
  direction: "inbound" | "outbound";
  message_text: string;
  audio_path: string | null;
  units_used: number;
  unit_kind: "message" | "sms" | "ivr_minute" | "speech";
  created_at: string;
}

export interface PlotEvent {
  id: string;
  owner_id: string;
  plot_id: string;
  event_type: string;
  title: string;
  message: string;
  source: string;
  payload: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

export type FeedbackScreen = "snapshot" | "plan" | "explain";

export interface AdviceFeedback {
  id: string;
  owner_id: string;
  plot_id: string;
  screen: FeedbackScreen;
  helpful: boolean | null;
  problem_report: string | null;
  language: Language;
  plan_id: string | null;
  message_id: string | null;
  created_at: string;
}

export const GeometrySchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("Point"),
    coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]),
  }),
  z.object({
    type: z.literal("Polygon"),
    coordinates: z
      .array(
        z.array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])).min(4)
      )
      .min(1),
  }),
]);

export const UpdateFarmerSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  village_or_woreda: z.string().trim().min(2).max(120).optional(),
});

export const UpdatePlotSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  geometry: GeometrySchema.optional(),
  area_ha: z.number().positive().max(10000).optional(),
  last_crop: z.string().trim().max(120).optional(),
  inputs_used: z.string().trim().max(240).optional(),
  problems: z.string().trim().max(300).optional(),
  needs_visit: z.boolean().optional(),
  needs_visit_note: z.string().trim().max(300).nullable().optional(),
  org_id: z.string().min(1).nullable().optional(),
});

export const CreateSeasonActivitySchema = z.object({
  season: z.enum(["Meher", "Belg"]).default("Meher"),
  year: z.number().int().min(2020).max(2100).default(new Date().getFullYear()),
  crop: z.string().trim().min(1).max(80),
  planting_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  activity_type: z
    .enum(["planting", "fertilizer", "weeding", "compost", "irrigation", "other"])
    .default("other"),
  input_type: z.string().trim().max(120).default(""),
  amount: z.string().trim().max(120).default(""),
  activity_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .default(() => new Date().toISOString().slice(0, 10)),
  notes: z.string().trim().max(300).default(""),
  voice_path: z.string().max(300).nullable().optional(),
});

export const WatchPreferencesSchema = z.object({
  muted_alert_types: z.array(z.enum(["dry_spell", "heavy_rain", "vegetation_drop"])),
});

export const CreateChannelLinkSchema = z.object({
  plot_id: z.string().min(1),
  channel: z.enum(["telegram", "sms", "ivr"]),
  phone_e164: z.string().trim().min(9).max(20),
  external_user_id: z.string().trim().max(120).nullable().optional(),
  language: z.enum(["en", "am", "om"]).default("en"),
  opt_in_now: z.boolean().default(false),
});

export const ChannelInboundSchema = z.object({
  phone_e164: z.string().trim().optional(),
  external_user_id: z.string().trim().optional(),
  text: z.string().trim().max(1000).optional(),
  voice_base64: z.string().optional(),
  voice_mime_type: z.string().optional(),
  voice_transcript_hint: z.string().max(400).optional(),
  call_minutes: z.number().nonnegative().max(60).optional(),
});

export const SoilCalibrationCreateSchema = z
  .object({
    source_type: z.enum(["lab", "test_strip"]),
    measured_at: z.string().optional(),
    ph: z.number().min(3).max(10).nullable().optional(),
    organic_carbon: z.number().nonnegative().max(200).nullable().optional(),
    nitrogen: z.number().nonnegative().max(50).nullable().optional(),
    phosphorus: z.number().nonnegative().max(500).nullable().optional(),
    potassium: z.number().nonnegative().max(2000).nullable().optional(),
    texture: z.string().trim().max(80).nullable().optional(),
    notes: z.string().trim().max(300).default(""),
  })
  .refine(
    (v) =>
      v.ph !== undefined && v.ph !== null
        ? true
        : v.organic_carbon !== undefined && v.organic_carbon !== null
          ? true
          : v.nitrogen !== undefined && v.nitrogen !== null
            ? true
            : v.phosphorus !== undefined && v.phosphorus !== null
              ? true
              : v.potassium !== undefined && v.potassium !== null
                ? true
                : Boolean(v.texture),
    { message: "Provide at least one measured soil value" }
  );

export const ModelSwitchSchema = z.object({
  mode: z.enum(["auto", "baseline"]),
});

export const AdviceFeedbackCreateSchema = z
  .object({
    screen: z.enum(["snapshot", "plan", "explain"]),
    helpful: z.boolean().nullable().optional(),
    problem_report: z.string().trim().max(600).nullable().optional(),
    language: z.enum(["en", "am", "om"]).default("en"),
    plan_id: z.string().max(100).nullable().optional(),
    message_id: z.string().max(100).nullable().optional(),
  })
  .refine(
    (v) =>
      v.helpful !== undefined && v.helpful !== null
        ? true
        : Boolean(v.problem_report && v.problem_report.trim().length > 0),
    { message: "Provide helpful rating or a problem report" }
  );

export const CreatePlotEventSchema = z.object({
  event_type: z.string().trim().min(1).max(60),
  title: z.string().trim().min(1).max(160),
  message: z.string().trim().min(1).max(600),
  source: z.string().trim().min(1).max(60).default("system"),
  payload: z.record(z.unknown()).default({}),
});

export const CreateFarmerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  village_or_woreda: z.string().trim().min(2).max(120),
  consent: z.literal(true),
  consent_version: z.string().trim().min(1).max(60).optional(),
  consent_purpose: z.string().trim().min(1).max(160).optional(),
  org_id: z.string().min(1).nullable().optional(),
  org_consent: z.boolean().optional(),
  org_consent_version: z.string().trim().min(1).max(60).optional(),
  org_consent_purpose: z.string().trim().min(1).max(160).optional(),
});

export const CreateOrgSchema = z.object({
  name: z.string().trim().min(2).max(140),
  org_type: z.enum(["cooperative", "union", "ngo"]),
  region_or_woreda: z.string().trim().max(140).default(""),
});

export const AddOrgMemberSchema = z.object({
  email: z.string().email(),
  role: z.enum(["admin", "agent", "member"]),
});

export const CreatePlotSchema = z
  .object({
    farmer_id: z.string().min(1).optional(),
    new_farmer: CreateFarmerSchema.optional(),
    name: z.string().trim().min(2).max(120),
    geometry: GeometrySchema,
    area_ha: z.number().positive().max(10000),
    last_crop: z.string().trim().max(120).default(""),
    inputs_used: z.string().trim().max(240).default(""),
    problems: z.string().trim().max(300).default(""),
    photo_storage_path: z.string().optional(),
    client_draft_id: z.string().trim().min(4).max(120).optional(),
    voice_answers: z
      .array(
        z.object({
          question_key: z.enum(["last_crop", "inputs_used", "problems"]),
          storage_path: z.string().optional(),
          transcript: z.string().optional(),
        })
      )
      .optional(),
  })
  .refine((val) => Boolean(val.farmer_id || val.new_farmer), {
    message: "Either farmer_id or new_farmer is required",
  });

export const PhotoCuesSchema = z.object({
  indicative: z.literal(true).default(true),
  colour: z.string().trim().min(1).max(80),
  surface_condition: z.string().trim().min(1).max(80),
  erosion_signs: z.string().trim().min(1).max(80),
  confidence: z.enum(["low", "medium", "high"]).default("low"),
  notes: z.string().max(200).optional(),
});

export const HarvestCreateSchema = z.object({
  season: z.enum(["Meher", "Belg"]),
  year: z.number().int().min(2000).max(2100),
  crop: z.string().trim().min(1).max(80),
  yield_quintal: z.number().nonnegative().max(100000),
  total_cost_etb: z.number().nonnegative().max(100000000),
  price_etb_per_quintal: z.number().nonnegative().max(1000000),
  estimated_yield_quintal: z.number().nonnegative().max(100000).nullable().optional(),
  client_draft_id: z.string().trim().min(4).max(120).optional(),
});

export const ConsentScopeSchema = z.enum([
  "plots_boundaries",
  "seasons_crops",
  "yields",
  "inputs",
  "harvest_financials",
]);

export const CreateConsentGrantSchema = z.object({
  farmer_id: z.string().min(1),
  partner_email: z.string().trim().email(),
  partner_name: z.string().trim().min(2).max(120),
  partner_kind: z.enum(["lender", "insurer", "agronomy_partner", "other"]).default("lender"),
  scopes: z.array(ConsentScopeSchema).min(1),
  duration_days: z.number().int().min(1).max(365).default(30),
  consent_language: z.enum(["en", "am", "om"]).default("en"),
  consent_confirmed: z.literal(true),
  consent_text: z.string().trim().min(5).max(800),
  consent_version: z.string().trim().min(1).max(60).optional(),
  consent_purpose: z.string().trim().min(1).max(160).optional(),
});
