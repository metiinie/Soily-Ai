import { z } from "zod";

export type Role = "farmer" | "agent" | "partner";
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
  share_token?: string;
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
  geometry?: GeoPoint | GeoPolygon;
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
export type Language = "en" | "am" | "om" | (string & {});
export type Confidence = "low" | "medium" | "high";
export type Season = "Meher" | "Belg";
export type CropId = "wheat" | "maize" | "tef" | "sorghum";

export interface UserProfile {
  id: string;
  email: string;
  role: Role;
  language: Language;
  full_name?: string;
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
  coordinates: [number, number]; // [lon, lat]
}

export interface GeoPolygon {
  type: "Polygon";
  coordinates: [number, number][][]; // [[[lon, lat], ...]]
}

export type PlotGeometry = GeoPoint | GeoPolygon;

export type WatchAlertType = "dry_spell" | "heavy_rain" | "vegetation_drop";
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

export type OrgType = "cooperative" | "union" | "ngo";
export type OrgMemberRole = "admin" | "agent" | "member";

export interface Organization {
  id: string;
  name: string;
  org_type: OrgType;
  region_or_woreda: string;
  created_by: string;
  created_at: string;
  my_role?: OrgMemberRole;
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

export interface CropGroupAnalytics {
  crop: string;
  n: number;
  total_area_ha: number;
  n_harvested_plots: number;
  harvest_completion_rate_pct: number;
  total_yield_q: number | null;
  avg_yield_q_per_ha: number | null;
  n_with_estimates: number;
  avg_estimated_q_per_ha: number | null;
  avg_actual_with_est_q_per_ha: number | null;
  yield_vs_est_delta_q_per_ha: number | null;
  cost_per_quintal_etb: number | null;
  cost_per_ha_etb: number | null;
  revenue_per_quintal_etb: number | null;
  revenue_per_ha_etb: number | null;
}

export interface SeasonProductionRow {
  year: number;
  season: Season;
  n: number;
  n_harvests: number;
  n_harvested_plots: number;
  harvest_completion_rate_pct: number;
  total_area_ha: number;
  harvested_area_ha: number | null;
  total_yield_q: number | null;
  avg_yield_q_per_ha: number | null;
  n_with_estimates: number;
  avg_estimated_q_per_ha: number | null;
  total_cost_etb: number | null;
  total_revenue_etb: number | null;
  net_return_etb: number | null;
  cost_per_quintal_etb: number | null;
  revenue_per_quintal_etb: number | null;
}

export interface OrgDashboardResult {
  organization: Organization;
  my_role: OrgMemberRole;
  filter: { season: Season | "ALL"; year: number | "ALL" };
  min_group_size: number;
  overview: {
    n: number;
    total_area_ha: number;
    n_harvested_plots: number;
    harvest_completion_rate_pct: number | null;
    total_yield_q: number | null;
    n_with_estimates: number;
    avg_estimated_q_per_ha: number | null;
    avg_actual_with_est_q_per_ha: number | null;
    cost_per_quintal_etb: number | null;
    cost_per_ha_etb: number | null;
    revenue_per_quintal_etb: number | null;
    revenue_per_ha_etb: number | null;
  };
  crop_groups: CropGroupAnalytics[];
  hidden_small_groups_count: number;
  hidden_small_groups_plots_count: number;
  production_history: SeasonProductionRow[];
}

export type ChannelKind = "telegram" | "sms" | "ivr";

export interface ChannelLink {
  id: string;
  owner_id: string;
  farmer_id: string;
  plot_id: string;
  channel: ChannelKind;
  phone_e164: string;
  external_user_id: string | null;
  language: Language;
  status: "pending" | "opted_in" | "opted_out";
  opted_in_at: string | null;
  opted_out_at: string | null;
  created_at: string;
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

// Zod validation schemas
export const GeometrySchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("Point"),
    coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]),
  }),
  z.object({
    type: z.literal("Polygon"),
    coordinates: z.array(
      z.array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])).min(4)
    ).min(1),
  }),
]);

export const CreateFarmerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  village_or_woreda: z.string().trim().min(2).max(120),
  consent: z.literal(true),
});

export const CreatePlotSchema = z.object({
  farmer_id: z.string().min(1).optional(),
  new_farmer: CreateFarmerSchema.optional(),
  name: z.string().trim().min(2).max(120),
  geometry: GeometrySchema,
  area_ha: z.number().positive().max(10000),
  last_crop: z.string().trim().max(120).default(""),
  inputs_used: z.string().trim().max(240).default(""),
  problems: z.string().trim().max(300).default(""),
  photo_storage_path: z.string().optional(),
  voice_answers: z
    .array(
      z.object({
        question_key: z.enum(["last_crop", "inputs_used", "problems"]),
        storage_path: z.string().optional(),
        transcript: z.string().optional(),
      })
    )
    .optional(),
}).refine((val) => Boolean(val.farmer_id || val.new_farmer), {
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
});
