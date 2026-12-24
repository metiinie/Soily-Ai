import crypto from "crypto";
import fsSync from "fs";
import { promises as fs } from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";
import type {
  ActivityType,
  AdviceFeedback,
  ChannelKind,
  ChannelLink,
  ChannelLinkStatus,
  ChannelLog,
  ChannelSession,
  ConsentAuditAction,
  ConsentAuditLog,
  ConsentGrant,
  ConsentScope,
  Farmer,
  FeedbackScreen,
  HarvestRecord,
  Language,
  Organization,
  OrganizationMember,
  OrgMemberRole,
  OrgType,
  PhotoCues,
  Plot,
  PlotEvent,
  PlotGeometry,
  PlotIndicator,
  PlotMedia,
  PlotMessage,
  PredictionLog,
  Role,
  Season,
  SeasonActivity,
  SeasonPlan,
  SoilCalibration,
  SoilSnapshot,
  UserProfile,
  WatchAlertType,
} from "../types";
import type { DataRepository } from "./repository";
import {
  SEED_FARMERS,
  SEED_HARVESTS,
  SEED_ORG_MEMBERS,
  SEED_ORGANIZATIONS,
  SEED_PLOTS,
  SEED_SNAPSHOTS,
  SEED_USERS,
} from "./seed-data";

export interface StoredUser extends UserProfile {
  passwordHash: string;
}

interface LegacyJsonDb {
  users?: StoredUser[];
  farmers?: Farmer[];
  plots?: Plot[];
  plot_media?: PlotMedia[];
  soil_snapshots?: SoilSnapshot[];
  season_plans?: SeasonPlan[];
  messages?: PlotMessage[];
  harvest_records?: HarvestRecord[];
  plot_events?: PlotEvent[];
  advice_feedback?: AdviceFeedback[];
  season_activities?: SeasonActivity[];
  plot_indicators?: PlotIndicator[];
  channel_links?: ChannelLink[];
  channel_sessions?: ChannelSession[];
  channel_logs?: ChannelLog[];
  organizations?: Organization[];
  organization_members?: OrganizationMember[];
  prediction_logs?: PredictionLog[];
  soil_calibrations?: SoilCalibration[];
  consent_grants?: ConsentGrant[];
  consent_audit_logs?: ConsentAuditLog[];
}

type SqlRow = Record<string, unknown>;

const dbCache = new Map<string, DatabaseSync>();

function getDataPaths() {
  const dataDir = process.env.SOILY_DATA_DIR || path.join(process.cwd(), ".soily-data");
  return {
    dataDir,
    dbFile: path.join(dataDir, "soily.db"),
    legacyJsonFile: path.join(dataDir, "db.json"),
    mediaDir: path.join(dataDir, "private-media"),
  };
}

function hashPassword(pw: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(pw, salt, 32).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(pw: string, storedHash: string): boolean {
  if (storedHash.startsWith("scrypt:")) {
    const parts = storedHash.split(":");
    if (parts.length !== 3) return false;
    const [, salt, hex] = parts;
    const expected = Buffer.from(hex, "hex");
    const actual = crypto.scryptSync(pw, salt, expected.length);
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  }
  const legacy = crypto.createHash("sha256").update(pw).digest("hex");
  const a = Buffer.from(legacy, "utf-8");
  const b = Buffer.from(storedHash, "utf-8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function parseNullableJson<T>(raw: unknown): T | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }
  return raw as T;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('farmer', 'agent', 'partner')) DEFAULT 'farmer',
  language TEXT NOT NULL DEFAULT 'en',
  full_name TEXT
);

CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  org_type TEXT NOT NULL CHECK (org_type IN ('cooperative', 'union', 'ngo')),
  region_or_woreda TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS organization_members (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_email TEXT,
  user_name TEXT,
  role TEXT NOT NULL CHECK (role IN ('admin', 'agent', 'member')),
  created_at TEXT NOT NULL,
  UNIQUE (org_id, user_id)
);

CREATE TABLE IF NOT EXISTS farmers (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  village_or_woreda TEXT NOT NULL,
  consent_at TEXT NOT NULL,
  consent_version TEXT NOT NULL DEFAULT 'pilot-v1',
  consent_purpose TEXT NOT NULL DEFAULT 'plot_advisory_and_record_keeping',
  consent_actor TEXT NOT NULL DEFAULT '',
  org_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
  org_consent_at TEXT,
  org_consent_version TEXT,
  org_consent_purpose TEXT,
  org_consent_actor TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS farmers_owner_idx ON farmers (owner_id);

CREATE TABLE IF NOT EXISTS plots (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  farmer_id TEXT NOT NULL REFERENCES farmers(id) ON DELETE CASCADE,
  farmer_name TEXT,
  village_or_woreda TEXT,
  name TEXT NOT NULL,
  geometry_json TEXT NOT NULL,
  area_ha REAL NOT NULL DEFAULT 0.25,
  last_crop TEXT NOT NULL DEFAULT '',
  inputs_used TEXT NOT NULL DEFAULT '',
  problems TEXT NOT NULL DEFAULT '',
  needs_visit INTEGER NOT NULL DEFAULT 0,
  needs_visit_note TEXT,
  needs_visit_at TEXT,
  muted_alert_types_json TEXT NOT NULL DEFAULT '[]',
  org_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS plots_owner_idx ON plots (owner_id);
CREATE INDEX IF NOT EXISTS plots_farmer_idx ON plots (farmer_id);
CREATE INDEX IF NOT EXISTS plots_org_idx ON plots (org_id);

CREATE TABLE IF NOT EXISTS plot_media (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plot_id TEXT NOT NULL REFERENCES plots(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('soil_photo', 'voice_answer')),
  question_key TEXT,
  storage_path TEXT NOT NULL,
  transcript TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS plot_media_plot_idx ON plot_media (plot_id);

CREATE TABLE IF NOT EXISTS soil_snapshots (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plot_id TEXT NOT NULL REFERENCES plots(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  depth TEXT NOT NULL DEFAULT '0-20cm',
  properties_json TEXT NOT NULL,
  photo_cues_json TEXT,
  fetched_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS soil_snapshots_plot_idx ON soil_snapshots (plot_id, fetched_at DESC);

CREATE TABLE IF NOT EXISTS season_plans (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plot_id TEXT NOT NULL REFERENCES plots(id) ON DELETE CASCADE,
  season TEXT NOT NULL CHECK (season IN ('Meher', 'Belg')),
  year INTEGER NOT NULL,
  crop TEXT NOT NULL,
  ranked_options_json TEXT NOT NULL DEFAULT '[]',
  recommendations_json TEXT NOT NULL DEFAULT '[]',
  rules_version TEXT NOT NULL,
  source_system TEXT NOT NULL DEFAULT 'SAMPLE',
  validated INTEGER NOT NULL DEFAULT 0,
  yield_estimate_json TEXT,
  profit_estimate_json TEXT,
  history_summary_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS season_plans_plot_idx ON season_plans (plot_id, created_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plot_id TEXT NOT NULL REFERENCES plots(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  text TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  audio_path TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_plot_idx ON messages (plot_id, created_at ASC);

CREATE TABLE IF NOT EXISTS harvest_records (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plot_id TEXT NOT NULL REFERENCES plots(id) ON DELETE CASCADE,
  season TEXT NOT NULL CHECK (season IN ('Meher', 'Belg')),
  year INTEGER NOT NULL,
  crop TEXT NOT NULL,
  yield_quintal REAL NOT NULL,
  total_cost_etb REAL NOT NULL,
  price_etb_per_quintal REAL NOT NULL,
  estimated_yield_quintal REAL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS harvest_records_plot_idx ON harvest_records (plot_id, created_at DESC);

CREATE TABLE IF NOT EXISTS plot_events (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plot_id TEXT NOT NULL REFERENCES plots(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'system',
  payload_json TEXT NOT NULL DEFAULT '{}',
  read_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS plot_events_plot_idx ON plot_events (plot_id, created_at DESC);

CREATE TABLE IF NOT EXISTS advice_feedback (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plot_id TEXT NOT NULL REFERENCES plots(id) ON DELETE CASCADE,
  screen TEXT NOT NULL CHECK (screen IN ('snapshot', 'plan', 'explain')),
  helpful INTEGER,
  problem_report TEXT,
  language TEXT NOT NULL DEFAULT 'en',
  plan_id TEXT,
  message_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS advice_feedback_plot_idx ON advice_feedback (plot_id, created_at DESC);

CREATE TABLE IF NOT EXISTS season_activities (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plot_id TEXT NOT NULL REFERENCES plots(id) ON DELETE CASCADE,
  season TEXT NOT NULL CHECK (season IN ('Meher', 'Belg')),
  year INTEGER NOT NULL,
  crop TEXT NOT NULL,
  planting_date TEXT,
  activity_type TEXT NOT NULL CHECK (activity_type IN ('planting', 'fertilizer', 'weeding', 'compost', 'irrigation', 'other')),
  input_type TEXT NOT NULL DEFAULT '',
  amount TEXT NOT NULL DEFAULT '',
  activity_date TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  voice_path TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS season_activities_plot_idx ON season_activities (plot_id, activity_date DESC);

CREATE TABLE IF NOT EXISTS plot_indicators (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plot_id TEXT NOT NULL REFERENCES plots(id) ON DELETE CASCADE,
  observed_date TEXT NOT NULL,
  crop TEXT NOT NULL,
  crop_stage_id TEXT NOT NULL,
  days_after_planting INTEGER,
  rain_7d_mm REAL,
  rain_status TEXT NOT NULL CHECK (rain_status IN ('low', 'normal', 'high', 'no_data')),
  weather_confidence TEXT NOT NULL CHECK (weather_confidence IN ('low', 'medium', 'high')),
  ndvi_range_json TEXT,
  peer_median_ndvi REAL,
  vegetation_status TEXT NOT NULL CHECK (vegetation_status IN ('below_normal', 'normal', 'above_normal', 'no_data')),
  satellite_confidence TEXT NOT NULL CHECK (satellite_confidence IN ('low', 'medium', 'high')),
  raw_data_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  UNIQUE (plot_id, observed_date)
);
CREATE INDEX IF NOT EXISTS plot_indicators_plot_idx ON plot_indicators (plot_id, observed_date DESC);

CREATE TABLE IF NOT EXISTS channel_links (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  farmer_id TEXT NOT NULL REFERENCES farmers(id) ON DELETE CASCADE,
  plot_id TEXT NOT NULL REFERENCES plots(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('telegram', 'sms', 'ivr')),
  phone_e164 TEXT NOT NULL,
  external_user_id TEXT,
  language TEXT NOT NULL DEFAULT 'en',
  status TEXT NOT NULL CHECK (status IN ('pending', 'opted_in', 'opted_out')) DEFAULT 'pending',
  opted_in_at TEXT,
  opted_out_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS channel_links_plot_idx ON channel_links (plot_id);
CREATE INDEX IF NOT EXISTS channel_links_endpoint_idx ON channel_links (channel, phone_e164, external_user_id);

CREATE TABLE IF NOT EXISTS channel_sessions (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel_link_id TEXT NOT NULL REFERENCES channel_links(id) ON DELETE CASCADE,
  plot_id TEXT NOT NULL REFERENCES plots(id) ON DELETE CASCADE,
  step TEXT NOT NULL,
  pending_value REAL,
  draft_data_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS channel_sessions_link_idx ON channel_sessions (owner_id, channel_link_id);

CREATE TABLE IF NOT EXISTS channel_logs (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plot_id TEXT NOT NULL REFERENCES plots(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('telegram', 'sms', 'ivr')),
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  message_text TEXT NOT NULL,
  audio_path TEXT,
  units_used REAL NOT NULL DEFAULT 1,
  unit_kind TEXT NOT NULL CHECK (unit_kind IN ('message', 'sms', 'ivr_minute', 'speech')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS channel_logs_owner_idx ON channel_logs (owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS prediction_logs (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plot_id TEXT NOT NULL REFERENCES plots(id) ON DELETE CASCADE,
  plan_id TEXT REFERENCES season_plans(id) ON DELETE SET NULL,
  season TEXT NOT NULL CHECK (season IN ('Meher', 'Belg')),
  year INTEGER NOT NULL,
  crop TEXT NOT NULL,
  model_version TEXT NOT NULL,
  is_baseline INTEGER NOT NULL DEFAULT 1,
  yield_range_q_json TEXT NOT NULL,
  profit_range_etb_json TEXT,
  confidence TEXT NOT NULL CHECK (confidence IN ('low', 'medium', 'high')),
  reasons_json TEXT NOT NULL DEFAULT '[]',
  estimated_at TEXT NOT NULL,
  actual_harvest_id TEXT REFERENCES harvest_records(id) ON DELETE SET NULL,
  actual_yield_q REAL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS prediction_logs_plot_idx ON prediction_logs (plot_id, created_at DESC);

CREATE TABLE IF NOT EXISTS soil_calibrations (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plot_id TEXT NOT NULL REFERENCES plots(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL CHECK (source_type IN ('lab', 'test_strip')),
  measured_at TEXT NOT NULL,
  ph REAL,
  organic_carbon REAL,
  nitrogen REAL,
  phosphorus REAL,
  potassium REAL,
  texture TEXT,
  provider_snapshot_id TEXT REFERENCES soil_snapshots(id) ON DELETE SET NULL,
  comparison_deltas_json TEXT NOT NULL DEFAULT '{}',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS soil_calibrations_plot_idx ON soil_calibrations (plot_id, measured_at DESC);

CREATE TABLE IF NOT EXISTS consent_grants (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  farmer_id TEXT NOT NULL REFERENCES farmers(id) ON DELETE CASCADE,
  partner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  partner_email TEXT NOT NULL,
  partner_name TEXT NOT NULL,
  partner_kind TEXT NOT NULL CHECK (partner_kind IN ('lender', 'insurer', 'agronomy_partner', 'other')) DEFAULT 'lender',
  scopes_json TEXT NOT NULL DEFAULT '[]',
  consent_language TEXT NOT NULL DEFAULT 'en',
  consent_text TEXT NOT NULL,
  consent_version TEXT NOT NULL DEFAULT 'pilot-v1',
  consent_purpose TEXT NOT NULL DEFAULT 'partner_read_only_sharing',
  consent_actor TEXT NOT NULL DEFAULT '',
  granted_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS consent_grants_owner_idx ON consent_grants (owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS consent_audit_logs (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  grant_id TEXT NOT NULL REFERENCES consent_grants(id) ON DELETE CASCADE,
  farmer_id TEXT NOT NULL REFERENCES farmers(id) ON DELETE CASCADE,
  actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL DEFAULT 'share-link',
  action TEXT NOT NULL CHECK (action IN ('grant', 'revoke', 'view', 'pdf_download', 'link_access')),
  scopes_accessed_json TEXT NOT NULL DEFAULT '[]',
  channel TEXT NOT NULL DEFAULT 'app',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS consent_audit_owner_idx ON consent_audit_logs (owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS system_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_usage_counters (
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  scope_key TEXT NOT NULL,
  count REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (day, kind, scope_key)
);

CREATE TABLE IF NOT EXISTS webhook_events (
  channel TEXT NOT NULL,
  event_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (channel, event_id)
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scope TEXT NOT NULL,
  key TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, scope, key)
);
`;

function withTransaction(db: DatabaseSync, fn: () => void): void {
  db.exec("BEGIN IMMEDIATE");
  try {
    fn();
    db.exec("COMMIT");
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // Ignore rollback failure
    }
    throw err;
  }
}

function importStateIntoDb(db: DatabaseSync, state: LegacyJsonDb): void {
  const insUser = db.prepare(
    `INSERT OR IGNORE INTO users (id, email, password_hash, role, language, full_name)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  for (const u of state.users ?? []) {
    insUser.run(
      u.id,
      u.email.trim().toLowerCase(),
      u.passwordHash,
      u.role,
      u.language || "en",
      u.full_name ?? null
    );
  }

  const insOrg = db.prepare(
    `INSERT OR IGNORE INTO organizations (id, name, org_type, region_or_woreda, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  for (const o of state.organizations ?? []) {
    insOrg.run(o.id, o.name, o.org_type, o.region_or_woreda || "", o.created_by, o.created_at);
  }

  const insOrgMem = db.prepare(
    `INSERT OR IGNORE INTO organization_members (id, org_id, user_id, user_email, user_name, role, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  for (const m of state.organization_members ?? []) {
    insOrgMem.run(
      m.id,
      m.org_id,
      m.user_id,
      m.user_email ?? null,
      m.user_name ?? null,
      m.role,
      m.created_at
    );
  }

  const insFarmer = db.prepare(
    `INSERT OR IGNORE INTO farmers (id, owner_id, name, village_or_woreda, consent_at, org_id, org_consent_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const f of state.farmers ?? []) {
    insFarmer.run(
      f.id,
      f.owner_id,
      f.name,
      f.village_or_woreda,
      f.consent_at,
      f.org_id ?? null,
      f.org_consent_at ?? null,
      f.created_at
    );
  }

  const insPlot = db.prepare(
    `INSERT OR IGNORE INTO plots
     (id, owner_id, farmer_id, farmer_name, village_or_woreda, name, geometry_json, area_ha, last_crop, inputs_used, problems, needs_visit, needs_visit_note, needs_visit_at, muted_alert_types_json, org_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const p of state.plots ?? []) {
    insPlot.run(
      p.id,
      p.owner_id,
      p.farmer_id,
      p.farmer_name ?? null,
      p.village_or_woreda ?? null,
      p.name,
      JSON.stringify(p.geometry),
      p.area_ha,
      p.last_crop || "",
      p.inputs_used || "",
      p.problems || "",
      p.needs_visit ? 1 : 0,
      p.needs_visit_note ?? null,
      p.needs_visit_at ?? null,
      JSON.stringify(p.muted_alert_types ?? []),
      p.org_id ?? null,
      p.created_at
    );
  }

  const insMedia = db.prepare(
    `INSERT OR IGNORE INTO plot_media (id, owner_id, plot_id, kind, question_key, storage_path, transcript, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const m of state.plot_media ?? []) {
    insMedia.run(
      m.id,
      m.owner_id,
      m.plot_id,
      m.kind,
      m.question_key ?? null,
      m.storage_path,
      m.transcript ?? null,
      m.created_at
    );
  }

  const insSnap = db.prepare(
    `INSERT OR IGNORE INTO soil_snapshots (id, owner_id, plot_id, source, depth, properties_json, photo_cues_json, fetched_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const s of state.soil_snapshots ?? []) {
    insSnap.run(
      s.id,
      s.owner_id,
      s.plot_id,
      s.source,
      s.depth || "0-20cm",
      JSON.stringify(s.properties || {}),
      s.photo_cues ? JSON.stringify(s.photo_cues) : null,
      s.fetched_at
    );
  }

  const insPlan = db.prepare(
    `INSERT OR IGNORE INTO season_plans
     (id, owner_id, plot_id, season, year, crop, ranked_options_json, recommendations_json, rules_version, source_system, validated, yield_estimate_json, profit_estimate_json, history_summary_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const p of state.season_plans ?? []) {
    insPlan.run(
      p.id,
      p.owner_id,
      p.plot_id,
      p.season,
      p.year,
      p.crop,
      JSON.stringify(p.ranked_options || []),
      JSON.stringify(p.recommendations || []),
      p.rules_version,
      p.source_system || "SAMPLE",
      p.validated ? 1 : 0,
      p.yield_estimate ? JSON.stringify(p.yield_estimate) : null,
      p.profit_estimate ? JSON.stringify(p.profit_estimate) : null,
      p.history_summary ? JSON.stringify(p.history_summary) : null,
      p.created_at
    );
  }

  const insMsg = db.prepare(
    `INSERT OR IGNORE INTO messages (id, owner_id, plot_id, role, text, language, audio_path, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const m of state.messages ?? []) {
    insMsg.run(m.id, m.owner_id, m.plot_id, m.role, m.text, m.language, m.audio_path ?? null, m.created_at);
  }

  const insHarvest = db.prepare(
    `INSERT OR IGNORE INTO harvest_records
     (id, owner_id, plot_id, season, year, crop, yield_quintal, total_cost_etb, price_etb_per_quintal, estimated_yield_quintal, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const h of state.harvest_records ?? []) {
    insHarvest.run(
      h.id,
      h.owner_id,
      h.plot_id,
      h.season,
      h.year,
      h.crop,
      h.yield_quintal,
      h.total_cost_etb,
      h.price_etb_per_quintal,
      h.estimated_yield_quintal ?? null,
      h.created_at
    );
  }

  const insEvent = db.prepare(
    `INSERT OR IGNORE INTO plot_events (id, owner_id, plot_id, event_type, title, message, source, payload_json, read_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const e of state.plot_events ?? []) {
    insEvent.run(
      e.id,
      e.owner_id,
      e.plot_id,
      e.event_type,
      e.title,
      e.message,
      e.source || "system",
      JSON.stringify(e.payload || {}),
      e.read_at ?? null,
      e.created_at
    );
  }

  const insFb = db.prepare(
    `INSERT OR IGNORE INTO advice_feedback (id, owner_id, plot_id, screen, helpful, problem_report, language, plan_id, message_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const f of state.advice_feedback ?? []) {
    insFb.run(
      f.id,
      f.owner_id,
      f.plot_id,
      f.screen,
      f.helpful === null || f.helpful === undefined ? null : f.helpful ? 1 : 0,
      f.problem_report ?? null,
      f.language,
      f.plan_id ?? null,
      f.message_id ?? null,
      f.created_at
    );
  }

  const insAct = db.prepare(
    `INSERT OR IGNORE INTO season_activities
     (id, owner_id, plot_id, season, year, crop, planting_date, activity_type, input_type, amount, activity_date, notes, voice_path, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const a of state.season_activities ?? []) {
    insAct.run(
      a.id,
      a.owner_id,
      a.plot_id,
      a.season,
      a.year,
      a.crop,
      a.planting_date ?? null,
      a.activity_type,
      a.input_type || "",
      a.amount || "",
      a.activity_date,
      a.notes || "",
      a.voice_path ?? null,
      a.created_at
    );
  }

  const insInd = db.prepare(
    `INSERT OR IGNORE INTO plot_indicators
     (id, owner_id, plot_id, observed_date, crop, crop_stage_id, days_after_planting, rain_7d_mm, rain_status, weather_confidence, ndvi_range_json, peer_median_ndvi, vegetation_status, satellite_confidence, raw_data_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const i of state.plot_indicators ?? []) {
    insInd.run(
      i.id,
      i.owner_id,
      i.plot_id,
      i.observed_date,
      i.crop,
      i.crop_stage_id,
      i.days_after_planting ?? null,
      i.rain_7d_mm ?? null,
      i.rain_status,
      i.weather_confidence,
      i.ndvi_range ? JSON.stringify(i.ndvi_range) : null,
      i.peer_median_ndvi ?? null,
      i.vegetation_status,
      i.satellite_confidence,
      JSON.stringify(i.raw_data || {}),
      i.created_at
    );
  }

  const insChLink = db.prepare(
    `INSERT OR IGNORE INTO channel_links
     (id, owner_id, farmer_id, plot_id, channel, phone_e164, external_user_id, language, status, opted_in_at, opted_out_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const l of state.channel_links ?? []) {
    insChLink.run(
      l.id,
      l.owner_id,
      l.farmer_id,
      l.plot_id,
      l.channel,
      l.phone_e164,
      l.external_user_id ?? null,
      l.language,
      l.status,
      l.opted_in_at ?? null,
      l.opted_out_at ?? null,
      l.created_at
    );
  }

  const insChSess = db.prepare(
    `INSERT OR IGNORE INTO channel_sessions (id, owner_id, channel_link_id, plot_id, step, pending_value, draft_data_json, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const s of state.channel_sessions ?? []) {
    insChSess.run(
      s.id,
      s.owner_id,
      s.channel_link_id,
      s.plot_id,
      s.step,
      s.pending_value ?? null,
      JSON.stringify(s.draft_data || {}),
      s.updated_at
    );
  }

  const insChLog = db.prepare(
    `INSERT OR IGNORE INTO channel_logs (id, owner_id, plot_id, channel, direction, message_text, audio_path, units_used, unit_kind, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const l of state.channel_logs ?? []) {
    insChLog.run(
      l.id,
      l.owner_id,
      l.plot_id,
      l.channel,
      l.direction,
      l.message_text,
      l.audio_path ?? null,
      l.units_used,
      l.unit_kind,
      l.created_at
    );
  }

  const insPred = db.prepare(
    `INSERT OR IGNORE INTO prediction_logs
     (id, owner_id, plot_id, plan_id, season, year, crop, model_version, is_baseline, yield_range_q_json, profit_range_etb_json, confidence, reasons_json, estimated_at, actual_harvest_id, actual_yield_q, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const p of state.prediction_logs ?? []) {
    insPred.run(
      p.id,
      p.owner_id,
      p.plot_id,
      p.plan_id ?? null,
      p.season,
      p.year,
      p.crop,
      p.model_version,
      p.is_baseline ? 1 : 0,
      JSON.stringify(p.yield_range_q),
      p.profit_range_etb ? JSON.stringify(p.profit_range_etb) : null,
      p.confidence,
      JSON.stringify(p.reasons || []),
      p.estimated_at,
      p.actual_harvest_id ?? null,
      p.actual_yield_q ?? null,
      p.created_at
    );
  }

  const insCal = db.prepare(
    `INSERT OR IGNORE INTO soil_calibrations
     (id, owner_id, plot_id, source_type, measured_at, ph, organic_carbon, nitrogen, phosphorus, potassium, texture, provider_snapshot_id, comparison_deltas_json, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const c of state.soil_calibrations ?? []) {
    insCal.run(
      c.id,
      c.owner_id,
      c.plot_id,
      c.source_type,
      c.measured_at,
      c.ph ?? null,
      c.organic_carbon ?? null,
      c.nitrogen ?? null,
      c.phosphorus ?? null,
      c.potassium ?? null,
      c.texture ?? null,
      c.provider_snapshot_id ?? null,
      JSON.stringify(c.comparison_deltas || {}),
      c.notes || "",
      c.created_at
    );
  }

  const insGrant = db.prepare(
    `INSERT OR IGNORE INTO consent_grants
     (id, owner_id, farmer_id, partner_user_id, partner_email, partner_name, partner_kind, scopes_json, consent_language, consent_text, granted_at, expires_at, revoked_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const g of state.consent_grants ?? []) {
    insGrant.run(
      g.id,
      g.owner_id,
      g.farmer_id,
      g.partner_user_id ?? null,
      g.partner_email.trim().toLowerCase(),
      g.partner_name,
      g.partner_kind,
      JSON.stringify(g.scopes || []),
      g.consent_language,
      g.consent_text,
      g.granted_at,
      g.expires_at,
      g.revoked_at ?? null,
      g.created_at
    );
  }

  const insAudit = db.prepare(
    `INSERT OR IGNORE INTO consent_audit_logs
     (id, owner_id, grant_id, farmer_id, actor_id, actor_email, action, scopes_accessed_json, channel, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const a of state.consent_audit_logs ?? []) {
    insAudit.run(
      a.id,
      a.owner_id,
      a.grant_id,
      a.farmer_id,
      a.actor_id ?? null,
      a.actor_email,
      a.action,
      JSON.stringify(a.scopes_accessed || []),
      a.channel || "app",
      a.note || "",
      a.created_at
    );
  }
}

function getDb(): DatabaseSync {
  const { dataDir, dbFile, legacyJsonFile } = getDataPaths();
  const cached = dbCache.get(dbFile);
  if (cached) {
    if (fsSync.existsSync(dbFile)) return cached;
    try {
      cached.close();
    } catch {
      // Ignore close error
    }
    dbCache.delete(dbFile);
  }

  fsSync.mkdirSync(dataDir, { recursive: true });
  const isNewFile = !fsSync.existsSync(dbFile);
  const db = new DatabaseSync(dbFile);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec(SCHEMA_SQL);

  // Safe additive column migrations for pre-existing pilot SQLite databases
  const ensureColumn = (table: string, column: string, ddlType: string) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddlType}`);
    }
  };
  ensureColumn("farmers", "consent_version", "TEXT NOT NULL DEFAULT 'pilot-v1'");
  ensureColumn(
    "farmers",
    "consent_purpose",
    "TEXT NOT NULL DEFAULT 'plot_advisory_and_record_keeping'"
  );
  ensureColumn("farmers", "consent_actor", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("farmers", "org_consent_version", "TEXT");
  ensureColumn("farmers", "org_consent_purpose", "TEXT");
  ensureColumn("farmers", "org_consent_actor", "TEXT");
  ensureColumn("consent_grants", "consent_version", "TEXT NOT NULL DEFAULT 'pilot-v1'");
  ensureColumn(
    "consent_grants",
    "consent_purpose",
    "TEXT NOT NULL DEFAULT 'partner_read_only_sharing'"
  );
  ensureColumn("consent_grants", "consent_actor", "TEXT NOT NULL DEFAULT ''");

  const countRow = db.prepare("SELECT COUNT(*) AS cnt FROM users").get() as { cnt: number };
  if (countRow.cnt === 0) {
    if (isNewFile && fsSync.existsSync(legacyJsonFile)) {
      try {
        const legacy = JSON.parse(fsSync.readFileSync(legacyJsonFile, "utf-8")) as LegacyJsonDb;
        withTransaction(db, () => importStateIntoDb(db, legacy));
      } catch {
        // Fallback to seed data if legacy db.json is unreadable
      }
    }
    const postMigrateCount = db.prepare("SELECT COUNT(*) AS cnt FROM users").get() as { cnt: number };
    if (postMigrateCount.cnt === 0) {
      withTransaction(db, () =>
        importStateIntoDb(db, {
          users: SEED_USERS.map(({ password, ...profile }) => ({
            ...profile,
            passwordHash: hashPassword(password),
          })),
          organizations: SEED_ORGANIZATIONS,
          organization_members: SEED_ORG_MEMBERS,
          farmers: SEED_FARMERS,
          plots: SEED_PLOTS,
          harvest_records: SEED_HARVESTS,
          soil_snapshots: SEED_SNAPSHOTS,
        })
      );
    }
  }

  dbCache.set(dbFile, db);
  return db;
}

export function closeAllSqliteConnectionsForTest(): void {
  for (const db of dbCache.values()) {
    try {
      db.close();
    } catch {
      // Ignore
    }
  }
  dbCache.clear();
}

export function getSystemState(key: string): string | null {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM system_state WHERE key = ? LIMIT 1")
    .get(key) as SqlRow | undefined;
  return row ? String(row.value) : null;
}

export function setSystemState(key: string, value: string): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO system_state (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(key, value, new Date().toISOString());
}

export function consumeDailyQuotaTransactional(params: {
  day: string;
  kind: string;
  userId: string;
  delta: number;
  userCap: number;
  globalCap: number;
}):
  | { allowed: true; remainingUser: number; remainingGlobal: number }
  | { allowed: false; scope: "user" | "global"; limit: number } {
  const db = getDb();
  const userScopeKey = `user:${params.userId}`;
  const globalScopeKey = "__global__";
  const now = new Date().toISOString();
  let outcome:
    | { allowed: true; remainingUser: number; remainingGlobal: number }
    | { allowed: false; scope: "user" | "global"; limit: number } = {
    allowed: false,
    scope: "global",
    limit: params.globalCap,
  };

  withTransaction(db, () => {
    const gRow = db
      .prepare(
        "SELECT count FROM daily_usage_counters WHERE day = ? AND kind = ? AND scope_key = ? LIMIT 1"
      )
      .get(params.day, params.kind, globalScopeKey) as SqlRow | undefined;
    const uRow = db
      .prepare(
        "SELECT count FROM daily_usage_counters WHERE day = ? AND kind = ? AND scope_key = ? LIMIT 1"
      )
      .get(params.day, params.kind, userScopeKey) as SqlRow | undefined;

    const currentGlobal = gRow ? Number(gRow.count) : 0;
    const currentUser = uRow ? Number(uRow.count) : 0;
    const nextGlobal = Math.round((currentGlobal + params.delta) * 100) / 100;
    const nextUser = Math.round((currentUser + params.delta) * 100) / 100;

    if (nextGlobal > params.globalCap) {
      outcome = { allowed: false, scope: "global", limit: params.globalCap };
      return;
    }
    if (nextUser > params.userCap) {
      outcome = { allowed: false, scope: "user", limit: params.userCap };
      return;
    }

    const upsert = db.prepare(
      `INSERT INTO daily_usage_counters (day, kind, scope_key, count, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (day, kind, scope_key) DO UPDATE SET count = excluded.count, updated_at = excluded.updated_at`
    );
    upsert.run(params.day, params.kind, globalScopeKey, nextGlobal, now);
    upsert.run(params.day, params.kind, userScopeKey, nextUser, now);

    outcome = {
      allowed: true,
      remainingUser: Math.max(0, Math.round((params.userCap - nextUser) * 100) / 100),
      remainingGlobal: Math.max(0, Math.round((params.globalCap - nextGlobal) * 100) / 100),
    };
  });

  return outcome;
}

export function getDailyGlobalUsage(day: string): Record<"speech" | "llm" | "sms" | "ivr_minutes", number> {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT kind, count FROM daily_usage_counters WHERE day = ? AND scope_key = '__global__'"
    )
    .all(day) as SqlRow[];
  const out = { speech: 0, llm: 0, sms: 0, ivr_minutes: 0 };
  for (const r of rows) {
    const k = String(r.kind) as keyof typeof out;
    if (k in out) out[k] = Number(r.count) || 0;
  }
  return out;
}

export function resetDailyUsageForTest(): void {
  const db = getDb();
  db.prepare("DELETE FROM daily_usage_counters").run();
}

function mapUserRow(row: SqlRow): StoredUser {
  return {
    id: String(row.id),
    email: String(row.email),
    passwordHash: String(row.password_hash),
    role: row.role as Role,
    language: String(row.language) as Language,
    full_name: row.full_name ? String(row.full_name) : undefined,
  };
}

function mapFarmerRow(row: SqlRow): Farmer {
  return {
    id: String(row.id),
    owner_id: String(row.owner_id),
    name: String(row.name),
    village_or_woreda: String(row.village_or_woreda),
    consent_at: String(row.consent_at),
    consent_version: String(row.consent_version || "pilot-v1"),
    consent_purpose: String(row.consent_purpose || "plot_advisory_and_record_keeping"),
    consent_actor: row.consent_actor ? String(row.consent_actor) : "",
    org_id: row.org_id ? String(row.org_id) : null,
    org_consent_at: row.org_consent_at ? String(row.org_consent_at) : null,
    org_consent_version: row.org_consent_version ? String(row.org_consent_version) : null,
    org_consent_purpose: row.org_consent_purpose ? String(row.org_consent_purpose) : null,
    org_consent_actor: row.org_consent_actor ? String(row.org_consent_actor) : null,
    created_at: String(row.created_at),
  };
}

function mapPlotRow(row: SqlRow): Plot {
  return {
    id: String(row.id),
    owner_id: String(row.owner_id),
    farmer_id: String(row.farmer_id),
    farmer_name: row.joined_farmer_name
      ? String(row.joined_farmer_name)
      : row.farmer_name
        ? String(row.farmer_name)
        : undefined,
    village_or_woreda: row.joined_village
      ? String(row.joined_village)
      : row.village_or_woreda
        ? String(row.village_or_woreda)
        : undefined,
    name: String(row.name),
    geometry: parseJson<PlotGeometry>(row.geometry_json, {
      type: "Point",
      coordinates: [38.74, 9.03],
    }),
    area_ha: Number(row.area_ha),
    last_crop: String(row.last_crop || ""),
    inputs_used: String(row.inputs_used || ""),
    problems: String(row.problems || ""),
    needs_visit: Boolean(row.needs_visit),
    needs_visit_note: row.needs_visit_note ? String(row.needs_visit_note) : null,
    needs_visit_at: row.needs_visit_at ? String(row.needs_visit_at) : null,
    muted_alert_types: parseJson<WatchAlertType[]>(row.muted_alert_types_json, []),
    org_id: row.org_id ? String(row.org_id) : null,
    created_at: String(row.created_at),
  };
}

function mapSnapshotRow(row: SqlRow): SoilSnapshot {
  return {
    id: String(row.id),
    owner_id: String(row.owner_id),
    plot_id: String(row.plot_id),
    source: String(row.source),
    depth: String(row.depth),
    properties: parseJson<SoilSnapshot["properties"]>(row.properties_json, {}),
    photo_cues: parseNullableJson<PhotoCues>(row.photo_cues_json),
    fetched_at: String(row.fetched_at),
  };
}

function mapPlanRow(row: SqlRow): SeasonPlan {
  return {
    id: String(row.id),
    owner_id: String(row.owner_id),
    plot_id: String(row.plot_id),
    season: row.season as Season,
    year: Number(row.year),
    crop: String(row.crop) as SeasonPlan["crop"],
    ranked_options: parseJson<SeasonPlan["ranked_options"]>(row.ranked_options_json, []),
    recommendations: parseJson<SeasonPlan["recommendations"]>(row.recommendations_json, []),
    rules_version: String(row.rules_version),
    source_system: String(row.source_system || "SAMPLE"),
    validated: Boolean(row.validated),
    yield_estimate: parseNullableJson<SeasonPlan["yield_estimate"]>(row.yield_estimate_json),
    profit_estimate: parseNullableJson<SeasonPlan["profit_estimate"]>(row.profit_estimate_json),
    history_summary: parseNullableJson<SeasonPlan["history_summary"]>(row.history_summary_json),
    created_at: String(row.created_at),
  };
}

function mapHarvestRow(row: SqlRow): HarvestRecord {
  return {
    id: String(row.id),
    owner_id: String(row.owner_id),
    plot_id: String(row.plot_id),
    season: row.season as Season,
    year: Number(row.year),
    crop: String(row.crop),
    yield_quintal: Number(row.yield_quintal),
    total_cost_etb: Number(row.total_cost_etb),
    price_etb_per_quintal: Number(row.price_etb_per_quintal),
    estimated_yield_quintal:
      row.estimated_yield_quintal === null || row.estimated_yield_quintal === undefined
        ? null
        : Number(row.estimated_yield_quintal),
    created_at: String(row.created_at),
  };
}

function mapActivityRow(row: SqlRow): SeasonActivity {
  return {
    id: String(row.id),
    owner_id: String(row.owner_id),
    plot_id: String(row.plot_id),
    season: row.season as Season,
    year: Number(row.year),
    crop: String(row.crop),
    planting_date: row.planting_date ? String(row.planting_date) : null,
    activity_type: row.activity_type as ActivityType,
    input_type: String(row.input_type || ""),
    amount: String(row.amount || ""),
    activity_date: String(row.activity_date),
    notes: String(row.notes || ""),
    voice_path: row.voice_path ? String(row.voice_path) : null,
    created_at: String(row.created_at),
  };
}

function mapIndicatorRow(row: SqlRow): PlotIndicator {
  return {
    id: String(row.id),
    owner_id: String(row.owner_id),
    plot_id: String(row.plot_id),
    observed_date: String(row.observed_date),
    crop: String(row.crop),
    crop_stage_id: String(row.crop_stage_id),
    days_after_planting:
      row.days_after_planting === null || row.days_after_planting === undefined
        ? null
        : Number(row.days_after_planting),
    rain_7d_mm:
      row.rain_7d_mm === null || row.rain_7d_mm === undefined ? null : Number(row.rain_7d_mm),
    rain_status: row.rain_status as PlotIndicator["rain_status"],
    weather_confidence: row.weather_confidence as PlotIndicator["weather_confidence"],
    ndvi_range: parseNullableJson<[number, number]>(row.ndvi_range_json),
    peer_median_ndvi:
      row.peer_median_ndvi === null || row.peer_median_ndvi === undefined
        ? null
        : Number(row.peer_median_ndvi),
    vegetation_status: row.vegetation_status as PlotIndicator["vegetation_status"],
    satellite_confidence: row.satellite_confidence as PlotIndicator["satellite_confidence"],
    raw_data: parseJson<Record<string, unknown>>(row.raw_data_json, {}),
    created_at: String(row.created_at),
  };
}

function mapConsentGrantRow(row: SqlRow): ConsentGrant {
  return {
    id: String(row.id),
    owner_id: String(row.owner_id),
    farmer_id: String(row.farmer_id),
    farmer_name: row.joined_farmer_name ? String(row.joined_farmer_name) : undefined,
    partner_user_id: row.partner_user_id ? String(row.partner_user_id) : null,
    partner_email: String(row.partner_email),
    partner_name: String(row.partner_name),
    partner_kind: row.partner_kind as ConsentGrant["partner_kind"],
    scopes: parseJson<ConsentScope[]>(row.scopes_json, []),
    consent_language: String(row.consent_language) as Language,
    consent_text: String(row.consent_text),
    consent_version: String(row.consent_version || "pilot-v1"),
    consent_purpose: String(row.consent_purpose || "partner_read_only_sharing"),
    consent_actor: row.consent_actor ? String(row.consent_actor) : "",
    granted_at: String(row.granted_at),
    expires_at: String(row.expires_at),
    revoked_at: row.revoked_at ? String(row.revoked_at) : null,
    created_at: String(row.created_at),
  };
}

export async function findLocalUserByEmail(email: string): Promise<StoredUser | null> {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1")
    .get(email.trim()) as SqlRow | undefined;
  return row ? mapUserRow(row) : null;
}

export async function findLocalUserById(id: string): Promise<UserProfile | null> {
  const db = getDb();
  const row = db.prepare("SELECT * FROM users WHERE id = ? LIMIT 1").get(id) as SqlRow | undefined;
  if (!row) return null;
  const { passwordHash: _, ...profile } = mapUserRow(row);
  return profile;
}

export async function verifyLocalCredentials(
  email: string,
  password: string
): Promise<UserProfile | null> {
  const user = await findLocalUserByEmail(email);
  if (!user || !verifyPassword(password, user.passwordHash)) return null;
  const { passwordHash: _, ...profile } = user;
  return profile;
}

export async function createLocalUser(input: {
  email: string;
  password: string;
  role: Role;
  language: Language;
  full_name?: string;
}): Promise<UserProfile> {
  const db = getDb();
  const normalizedEmail = input.email.trim().toLowerCase();
  const existing = db
    .prepare("SELECT id FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1")
    .get(normalizedEmail);
  if (existing) {
    throw new Error("Account with this email already exists");
  }
  const id = crypto.randomUUID();
  db.prepare(
    "INSERT INTO users (id, email, password_hash, role, language, full_name) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(
    id,
    normalizedEmail,
    hashPassword(input.password),
    input.role,
    input.language,
    input.full_name ?? null
  );
  return {
    id,
    email: normalizedEmail,
    role: input.role,
    language: input.language,
    full_name: input.full_name,
  };
}

export class SqliteDataRepository implements DataRepository {
  private assertPlotOwner(db: DatabaseSync, ownerId: string, plotId: string): void {
    const row = db
      .prepare("SELECT id FROM plots WHERE id = ? AND owner_id = ? LIMIT 1")
      .get(plotId, ownerId);
    if (!row) throw new Error("Plot not found");
  }

  async listFarmers(ownerId: string): Promise<Farmer[]> {
    const db = getDb();
    const rows = db
      .prepare("SELECT * FROM farmers WHERE owner_id = ? ORDER BY created_at DESC")
      .all(ownerId) as SqlRow[];
    return rows.map(mapFarmerRow);
  }

  async createFarmer(
    ownerId: string,
    input: {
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
    }
  ): Promise<Farmer> {
    const db = getDb();
    const farmer: Farmer = {
      id: crypto.randomUUID(),
      owner_id: ownerId,
      name: input.name,
      village_or_woreda: input.village_or_woreda,
      consent_at: input.consent_at,
      consent_version: input.consent_version || "pilot-v1",
      consent_purpose: input.consent_purpose || "plot_advisory_and_record_keeping",
      consent_actor: input.consent_actor || "",
      org_id: input.org_id ?? null,
      org_consent_at: input.org_consent_at ?? null,
      org_consent_version: input.org_consent_version ?? null,
      org_consent_purpose: input.org_consent_purpose ?? null,
      org_consent_actor: input.org_consent_actor ?? null,
      created_at: new Date().toISOString(),
    };
    db.prepare(
      `INSERT INTO farmers
       (id, owner_id, name, village_or_woreda, consent_at, consent_version, consent_purpose, consent_actor, org_id, org_consent_at, org_consent_version, org_consent_purpose, org_consent_actor, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      farmer.id,
      farmer.owner_id,
      farmer.name,
      farmer.village_or_woreda,
      farmer.consent_at,
      farmer.consent_version ?? "pilot-v1",
      farmer.consent_purpose ?? "plot_advisory_and_record_keeping",
      farmer.consent_actor ?? "",
      farmer.org_id ?? null,
      farmer.org_consent_at ?? null,
      farmer.org_consent_version ?? null,
      farmer.org_consent_purpose ?? null,
      farmer.org_consent_actor ?? null,
      farmer.created_at
    );
    return farmer;
  }

  async updateFarmer(
    ownerId: string,
    farmerId: string,
    input: { name?: string; village_or_woreda?: string }
  ): Promise<Farmer | null> {
    const db = getDb();
    const row = db
      .prepare("SELECT * FROM farmers WHERE id = ? AND owner_id = ? LIMIT 1")
      .get(farmerId, ownerId) as SqlRow | undefined;
    if (!row) return null;
    const current = mapFarmerRow(row);
    const updated: Farmer = {
      ...current,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.village_or_woreda !== undefined
        ? { village_or_woreda: input.village_or_woreda }
        : {}),
    };
    withTransaction(db, () => {
      db.prepare(
        "UPDATE farmers SET name = ?, village_or_woreda = ? WHERE id = ? AND owner_id = ?"
      ).run(updated.name, updated.village_or_woreda, farmerId, ownerId);
      db.prepare(
        "UPDATE plots SET farmer_name = ?, village_or_woreda = ? WHERE farmer_id = ? AND owner_id = ?"
      ).run(updated.name, updated.village_or_woreda, farmerId, ownerId);
    });
    return updated;
  }

  async deleteFarmer(ownerId: string, farmerId: string): Promise<boolean> {
    const db = getDb();
    const res = db
      .prepare("DELETE FROM farmers WHERE id = ? AND owner_id = ?")
      .run(farmerId, ownerId);
    return Number(res.changes) > 0;
  }

  async listPlots(ownerId: string): Promise<Plot[]> {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT p.*, f.name AS joined_farmer_name, f.village_or_woreda AS joined_village
         FROM plots p
         LEFT JOIN farmers f ON f.id = p.farmer_id AND f.owner_id = p.owner_id
         WHERE p.owner_id = ?
         ORDER BY p.created_at DESC`
      )
      .all(ownerId) as SqlRow[];
    return rows.map(mapPlotRow);
  }

  async getPlot(ownerId: string, plotId: string): Promise<Plot | null> {
    const db = getDb();
    const row = db
      .prepare(
        `SELECT p.*, f.name AS joined_farmer_name, f.village_or_woreda AS joined_village
         FROM plots p
         LEFT JOIN farmers f ON f.id = p.farmer_id AND f.owner_id = p.owner_id
         WHERE p.id = ? AND p.owner_id = ?
         LIMIT 1`
      )
      .get(plotId, ownerId) as SqlRow | undefined;
    return row ? mapPlotRow(row) : null;
  }

  async createPlot(
    ownerId: string,
    input: {
      farmer_id: string;
      name: string;
      geometry: PlotGeometry;
      area_ha: number;
      last_crop: string;
      inputs_used: string;
      problems: string;
      org_id?: string | null;
    }
  ): Promise<Plot> {
    const db = getDb();
    const farmerRow = db
      .prepare("SELECT * FROM farmers WHERE id = ? AND owner_id = ? LIMIT 1")
      .get(input.farmer_id, ownerId) as SqlRow | undefined;
    if (!farmerRow) {
      throw new Error("Farmer not found or access denied");
    }
    const farmer = mapFarmerRow(farmerRow);
    const plot: Plot = {
      id: crypto.randomUUID(),
      owner_id: ownerId,
      farmer_id: input.farmer_id,
      farmer_name: farmer.name,
      village_or_woreda: farmer.village_or_woreda,
      name: input.name,
      geometry: input.geometry,
      area_ha: input.area_ha,
      last_crop: input.last_crop,
      inputs_used: input.inputs_used,
      problems: input.problems,
      org_id:
        input.org_id !== undefined
          ? input.org_id
          : farmer.org_consent_at && farmer.org_id
            ? farmer.org_id
            : null,
      created_at: new Date().toISOString(),
    };
    db.prepare(
      `INSERT INTO plots
       (id, owner_id, farmer_id, farmer_name, village_or_woreda, name, geometry_json, area_ha, last_crop, inputs_used, problems, org_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      plot.id,
      plot.owner_id,
      plot.farmer_id,
      plot.farmer_name ?? null,
      plot.village_or_woreda ?? null,
      plot.name,
      JSON.stringify(plot.geometry),
      plot.area_ha,
      plot.last_crop,
      plot.inputs_used,
      plot.problems,
      plot.org_id ?? null,
      plot.created_at
    );
    return plot;
  }

  async updatePlot(
    ownerId: string,
    plotId: string,
    input: {
      name?: string;
      geometry?: PlotGeometry;
      area_ha?: number;
      last_crop?: string;
      inputs_used?: string;
      problems?: string;
      needs_visit?: boolean;
      needs_visit_note?: string | null;
      needs_visit_at?: string | null;
      muted_alert_types?: WatchAlertType[];
      org_id?: string | null;
    }
  ): Promise<Plot | null> {
    const db = getDb();
    const current = await this.getPlot(ownerId, plotId);
    if (!current) return null;
    const updated: Plot = {
      ...current,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.geometry !== undefined ? { geometry: input.geometry } : {}),
      ...(input.area_ha !== undefined ? { area_ha: input.area_ha } : {}),
      ...(input.last_crop !== undefined ? { last_crop: input.last_crop } : {}),
      ...(input.inputs_used !== undefined ? { inputs_used: input.inputs_used } : {}),
      ...(input.problems !== undefined ? { problems: input.problems } : {}),
      ...(input.needs_visit !== undefined ? { needs_visit: input.needs_visit } : {}),
      ...(input.needs_visit_note !== undefined
        ? { needs_visit_note: input.needs_visit_note }
        : {}),
      ...(input.needs_visit_at !== undefined ? { needs_visit_at: input.needs_visit_at } : {}),
      ...(input.muted_alert_types !== undefined
        ? { muted_alert_types: input.muted_alert_types }
        : {}),
      ...(input.org_id !== undefined ? { org_id: input.org_id } : {}),
    };
    db.prepare(
      `UPDATE plots
       SET name = ?, geometry_json = ?, area_ha = ?, last_crop = ?, inputs_used = ?, problems = ?,
           needs_visit = ?, needs_visit_note = ?, needs_visit_at = ?, muted_alert_types_json = ?, org_id = ?
       WHERE id = ? AND owner_id = ?`
    ).run(
      updated.name,
      JSON.stringify(updated.geometry),
      updated.area_ha,
      updated.last_crop,
      updated.inputs_used,
      updated.problems,
      updated.needs_visit ? 1 : 0,
      updated.needs_visit_note ?? null,
      updated.needs_visit_at ?? null,
      JSON.stringify(updated.muted_alert_types ?? []),
      updated.org_id ?? null,
      plotId,
      ownerId
    );
    return updated;
  }

  async addPlotMedia(
    ownerId: string,
    input: {
      plot_id: string;
      kind: "soil_photo" | "voice_answer";
      question_key?: string;
      storage_path: string;
      transcript?: string;
    }
  ): Promise<PlotMedia> {
    const db = getDb();
    this.assertPlotOwner(db, ownerId, input.plot_id);
    const media: PlotMedia = {
      id: crypto.randomUUID(),
      owner_id: ownerId,
      plot_id: input.plot_id,
      kind: input.kind,
      question_key: input.question_key,
      storage_path: input.storage_path,
      transcript: input.transcript,
      created_at: new Date().toISOString(),
    };
    db.prepare(
      `INSERT INTO plot_media (id, owner_id, plot_id, kind, question_key, storage_path, transcript, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      media.id,
      media.owner_id,
      media.plot_id,
      media.kind,
      media.question_key ?? null,
      media.storage_path,
      media.transcript ?? null,
      media.created_at
    );
    return media;
  }

  async listPlotMedia(ownerId: string, plotId: string): Promise<PlotMedia[]> {
    const db = getDb();
    const rows = db
      .prepare("SELECT * FROM plot_media WHERE owner_id = ? AND plot_id = ? ORDER BY created_at ASC")
      .all(ownerId, plotId) as SqlRow[];
    return rows.map((row) => ({
      id: String(row.id),
      owner_id: String(row.owner_id),
      plot_id: String(row.plot_id),
      kind: row.kind as PlotMedia["kind"],
      question_key: row.question_key ? String(row.question_key) : undefined,
      storage_path: String(row.storage_path),
      transcript: row.transcript ? String(row.transcript) : undefined,
      created_at: String(row.created_at),
    }));
  }

  async savePrivateFile(
    ownerId: string,
    filename: string,
    buffer: Buffer,
    mimeType: string
  ): Promise<string> {
    const { mediaDir } = getDataPaths();
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    const relPath = `${ownerId}/${Date.now()}-${crypto.randomBytes(4).toString("hex")}-${safeName}`;
    const fullPath = path.join(mediaDir, relPath);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, buffer);
    await fs.writeFile(`${fullPath}.meta.json`, JSON.stringify({ mimeType }), "utf-8");
    return relPath;
  }

  async readPrivateFile(
    ownerId: string,
    storagePath: string
  ): Promise<{ buffer: Buffer; mimeType: string } | null> {
    if (!storagePath.startsWith(`${ownerId}/`) || storagePath.includes("..")) {
      return null;
    }
    const { mediaDir } = getDataPaths();
    const fullPath = path.join(mediaDir, storagePath);
    try {
      const buffer = await fs.readFile(fullPath);
      let mimeType = "application/octet-stream";
      try {
        const meta = JSON.parse(await fs.readFile(`${fullPath}.meta.json`, "utf-8")) as {
          mimeType?: string;
        };
        if (meta.mimeType) mimeType = meta.mimeType;
      } catch {
        // Ignore missing meta
      }
      return { buffer, mimeType };
    } catch {
      return null;
    }
  }

  async getLatestSnapshot(ownerId: string, plotId: string): Promise<SoilSnapshot | null> {
    const db = getDb();
    const row = db
      .prepare(
        "SELECT * FROM soil_snapshots WHERE owner_id = ? AND plot_id = ? ORDER BY fetched_at DESC LIMIT 1"
      )
      .get(ownerId, plotId) as SqlRow | undefined;
    return row ? mapSnapshotRow(row) : null;
  }

  async saveSnapshot(
    ownerId: string,
    input: {
      plot_id: string;
      source: string;
      depth: string;
      properties: SoilSnapshot["properties"];
      photo_cues: PhotoCues | null;
    }
  ): Promise<SoilSnapshot> {
    const db = getDb();
    this.assertPlotOwner(db, ownerId, input.plot_id);
    const snap: SoilSnapshot = {
      id: crypto.randomUUID(),
      owner_id: ownerId,
      plot_id: input.plot_id,
      source: input.source,
      depth: input.depth,
      properties: input.properties,
      photo_cues: input.photo_cues,
      fetched_at: new Date().toISOString(),
    };
    db.prepare(
      `INSERT INTO soil_snapshots (id, owner_id, plot_id, source, depth, properties_json, photo_cues_json, fetched_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      snap.id,
      snap.owner_id,
      snap.plot_id,
      snap.source,
      snap.depth,
      JSON.stringify(snap.properties),
      snap.photo_cues ? JSON.stringify(snap.photo_cues) : null,
      snap.fetched_at
    );
    return snap;
  }

  async updateSnapshotPhotoCues(
    ownerId: string,
    plotId: string,
    cues: PhotoCues
  ): Promise<SoilSnapshot | null> {
    const db = getDb();
    const latest = await this.getLatestSnapshot(ownerId, plotId);
    if (!latest) return null;
    db.prepare("UPDATE soil_snapshots SET photo_cues_json = ? WHERE id = ? AND owner_id = ?").run(
      JSON.stringify(cues),
      latest.id,
      ownerId
    );
    return { ...latest, photo_cues: cues };
  }

  async getLatestPlan(ownerId: string, plotId: string): Promise<SeasonPlan | null> {
    const db = getDb();
    const row = db
      .prepare(
        "SELECT * FROM season_plans WHERE owner_id = ? AND plot_id = ? ORDER BY created_at DESC LIMIT 1"
      )
      .get(ownerId, plotId) as SqlRow | undefined;
    return row ? mapPlanRow(row) : null;
  }

  async listPlans(ownerId: string, plotId: string): Promise<SeasonPlan[]> {
    const db = getDb();
    const rows = db
      .prepare(
        "SELECT * FROM season_plans WHERE owner_id = ? AND plot_id = ? ORDER BY created_at DESC"
      )
      .all(ownerId, plotId) as SqlRow[];
    return rows.map(mapPlanRow);
  }

  async savePlan(
    ownerId: string,
    input: Omit<SeasonPlan, "id" | "owner_id" | "created_at">
  ): Promise<SeasonPlan> {
    const db = getDb();
    this.assertPlotOwner(db, ownerId, input.plot_id);
    const plan: SeasonPlan = {
      ...input,
      id: crypto.randomUUID(),
      owner_id: ownerId,
      created_at: new Date().toISOString(),
    };
    db.prepare(
      `INSERT INTO season_plans
       (id, owner_id, plot_id, season, year, crop, ranked_options_json, recommendations_json, rules_version, source_system, validated, yield_estimate_json, profit_estimate_json, history_summary_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      plan.id,
      plan.owner_id,
      plan.plot_id,
      plan.season,
      plan.year,
      plan.crop,
      JSON.stringify(plan.ranked_options),
      JSON.stringify(plan.recommendations),
      plan.rules_version,
      plan.source_system ?? "SAMPLE",
      plan.validated ? 1 : 0,
      plan.yield_estimate ? JSON.stringify(plan.yield_estimate) : null,
      plan.profit_estimate ? JSON.stringify(plan.profit_estimate) : null,
      plan.history_summary ? JSON.stringify(plan.history_summary) : null,
      plan.created_at
    );
    return plan;
  }

  async listMessages(ownerId: string, plotId: string): Promise<PlotMessage[]> {
    const db = getDb();
    const rows = db
      .prepare("SELECT * FROM messages WHERE owner_id = ? AND plot_id = ? ORDER BY created_at ASC")
      .all(ownerId, plotId) as SqlRow[];
    return rows.map((row) => ({
      id: String(row.id),
      owner_id: String(row.owner_id),
      plot_id: String(row.plot_id),
      role: row.role as PlotMessage["role"],
      text: String(row.text),
      language: String(row.language) as Language,
      audio_path: row.audio_path ? String(row.audio_path) : null,
      created_at: String(row.created_at),
    }));
  }

  async addMessage(
    ownerId: string,
    input: {
      plot_id: string;
      role: "user" | "assistant";
      text: string;
      language: Language;
      audio_path?: string | null;
    }
  ): Promise<PlotMessage> {
    const db = getDb();
    const msg: PlotMessage = {
      id: crypto.randomUUID(),
      owner_id: ownerId,
      plot_id: input.plot_id,
      role: input.role,
      text: input.text,
      language: input.language,
      audio_path: input.audio_path ?? null,
      created_at: new Date().toISOString(),
    };
    db.prepare(
      `INSERT INTO messages (id, owner_id, plot_id, role, text, language, audio_path, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      msg.id,
      msg.owner_id,
      msg.plot_id,
      msg.role,
      msg.text,
      msg.language,
      msg.audio_path ?? null,
      msg.created_at
    );
    return msg;
  }

  async listHarvests(ownerId: string, plotId: string): Promise<HarvestRecord[]> {
    const db = getDb();
    const rows = db
      .prepare(
        "SELECT * FROM harvest_records WHERE owner_id = ? AND plot_id = ? ORDER BY created_at DESC"
      )
      .all(ownerId, plotId) as SqlRow[];
    return rows.map(mapHarvestRow);
  }

  async addHarvest(
    ownerId: string,
    input: {
      plot_id: string;
      season: Season;
      year: number;
      crop: string;
      yield_quintal: number;
      total_cost_etb: number;
      price_etb_per_quintal: number;
      estimated_yield_quintal: number | null;
    }
  ): Promise<HarvestRecord> {
    const db = getDb();
    this.assertPlotOwner(db, ownerId, input.plot_id);
    const record: HarvestRecord = {
      id: crypto.randomUUID(),
      owner_id: ownerId,
      plot_id: input.plot_id,
      season: input.season,
      year: input.year,
      crop: input.crop,
      yield_quintal: input.yield_quintal,
      total_cost_etb: input.total_cost_etb,
      price_etb_per_quintal: input.price_etb_per_quintal,
      estimated_yield_quintal: input.estimated_yield_quintal,
      created_at: new Date().toISOString(),
    };
    db.prepare(
      `INSERT INTO harvest_records
       (id, owner_id, plot_id, season, year, crop, yield_quintal, total_cost_etb, price_etb_per_quintal, estimated_yield_quintal, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      record.id,
      record.owner_id,
      record.plot_id,
      record.season,
      record.year,
      record.crop,
      record.yield_quintal,
      record.total_cost_etb,
      record.price_etb_per_quintal,
      record.estimated_yield_quintal ?? null,
      record.created_at
    );
    return record;
  }

  async listPlotEvents(ownerId: string, plotId: string): Promise<PlotEvent[]> {
    const db = getDb();
    const rows = db
      .prepare(
        "SELECT * FROM plot_events WHERE owner_id = ? AND plot_id = ? ORDER BY created_at DESC"
      )
      .all(ownerId, plotId) as SqlRow[];
    return rows.map((row) => ({
      id: String(row.id),
      owner_id: String(row.owner_id),
      plot_id: String(row.plot_id),
      event_type: String(row.event_type),
      title: String(row.title),
      message: String(row.message),
      source: String(row.source || "system"),
      payload: parseJson<Record<string, unknown>>(row.payload_json, {}),
      read_at: row.read_at ? String(row.read_at) : null,
      created_at: String(row.created_at),
    }));
  }

  async addPlotEvent(
    ownerId: string,
    input: {
      plot_id: string;
      event_type: string;
      title: string;
      message: string;
      source?: string;
      payload?: Record<string, unknown>;
    }
  ): Promise<PlotEvent> {
    const db = getDb();
    this.assertPlotOwner(db, ownerId, input.plot_id);
    const event: PlotEvent = {
      id: crypto.randomUUID(),
      owner_id: ownerId,
      plot_id: input.plot_id,
      event_type: input.event_type,
      title: input.title,
      message: input.message,
      source: input.source || "system",
      payload: input.payload || {},
      read_at: null,
      created_at: new Date().toISOString(),
    };
    db.prepare(
      `INSERT INTO plot_events (id, owner_id, plot_id, event_type, title, message, source, payload_json, read_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      event.id,
      event.owner_id,
      event.plot_id,
      event.event_type,
      event.title,
      event.message,
      event.source,
      JSON.stringify(event.payload),
      event.read_at,
      event.created_at
    );
    return event;
  }

  async listFeedback(ownerId: string, plotId: string): Promise<AdviceFeedback[]> {
    const db = getDb();
    const rows = db
      .prepare(
        "SELECT * FROM advice_feedback WHERE owner_id = ? AND plot_id = ? ORDER BY created_at DESC"
      )
      .all(ownerId, plotId) as SqlRow[];
    return rows.map((row) => ({
      id: String(row.id),
      owner_id: String(row.owner_id),
      plot_id: String(row.plot_id),
      screen: row.screen as FeedbackScreen,
      helpful: row.helpful === null || row.helpful === undefined ? null : Boolean(row.helpful),
      problem_report: row.problem_report ? String(row.problem_report) : null,
      language: String(row.language) as Language,
      plan_id: row.plan_id ? String(row.plan_id) : null,
      message_id: row.message_id ? String(row.message_id) : null,
      created_at: String(row.created_at),
    }));
  }

  async addFeedback(
    ownerId: string,
    input: {
      plot_id: string;
      screen: FeedbackScreen;
      helpful: boolean | null;
      problem_report: string | null;
      language: Language;
      plan_id?: string | null;
      message_id?: string | null;
    }
  ): Promise<AdviceFeedback> {
    const db = getDb();
    this.assertPlotOwner(db, ownerId, input.plot_id);
    const entry: AdviceFeedback = {
      id: crypto.randomUUID(),
      owner_id: ownerId,
      plot_id: input.plot_id,
      screen: input.screen,
      helpful: input.helpful,
      problem_report: input.problem_report,
      language: input.language,
      plan_id: input.plan_id ?? null,
      message_id: input.message_id ?? null,
      created_at: new Date().toISOString(),
    };
    db.prepare(
      `INSERT INTO advice_feedback (id, owner_id, plot_id, screen, helpful, problem_report, language, plan_id, message_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      entry.id,
      entry.owner_id,
      entry.plot_id,
      entry.screen,
      entry.helpful === null ? null : entry.helpful ? 1 : 0,
      entry.problem_report ?? null,
      entry.language,
      entry.plan_id ?? null,
      entry.message_id ?? null,
      entry.created_at
    );
    return entry;
  }

  async listActivities(ownerId: string, plotId: string): Promise<SeasonActivity[]> {
    const db = getDb();
    const rows = db
      .prepare(
        "SELECT * FROM season_activities WHERE owner_id = ? AND plot_id = ? ORDER BY activity_date DESC"
      )
      .all(ownerId, plotId) as SqlRow[];
    return rows.map(mapActivityRow);
  }

  async addActivity(
    ownerId: string,
    input: {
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
    }
  ): Promise<SeasonActivity> {
    const db = getDb();
    this.assertPlotOwner(db, ownerId, input.plot_id);
    const entry: SeasonActivity = {
      id: crypto.randomUUID(),
      owner_id: ownerId,
      plot_id: input.plot_id,
      season: input.season,
      year: input.year,
      crop: input.crop,
      planting_date: input.planting_date,
      activity_type: input.activity_type,
      input_type: input.input_type,
      amount: input.amount,
      activity_date: input.activity_date,
      notes: input.notes,
      voice_path: input.voice_path ?? null,
      created_at: new Date().toISOString(),
    };
    db.prepare(
      `INSERT INTO season_activities
       (id, owner_id, plot_id, season, year, crop, planting_date, activity_type, input_type, amount, activity_date, notes, voice_path, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      entry.id,
      entry.owner_id,
      entry.plot_id,
      entry.season,
      entry.year,
      entry.crop,
      entry.planting_date ?? null,
      entry.activity_type,
      entry.input_type,
      entry.amount,
      entry.activity_date,
      entry.notes,
      entry.voice_path ?? null,
      entry.created_at
    );
    return entry;
  }

  async listIndicators(ownerId: string, plotId: string): Promise<PlotIndicator[]> {
    const db = getDb();
    const rows = db
      .prepare(
        "SELECT * FROM plot_indicators WHERE owner_id = ? AND plot_id = ? ORDER BY observed_date DESC"
      )
      .all(ownerId, plotId) as SqlRow[];
    return rows.map(mapIndicatorRow);
  }

  async upsertIndicator(
    ownerId: string,
    input: Omit<PlotIndicator, "id" | "owner_id" | "created_at">
  ): Promise<PlotIndicator> {
    const db = getDb();
    this.assertPlotOwner(db, ownerId, input.plot_id);
    const existing = db
      .prepare("SELECT id, created_at FROM plot_indicators WHERE plot_id = ? AND observed_date = ?")
      .get(input.plot_id, input.observed_date) as SqlRow | undefined;
    const id = existing ? String(existing.id) : crypto.randomUUID();
    const createdAt = existing ? String(existing.created_at) : new Date().toISOString();
    const record: PlotIndicator = { ...input, id, owner_id: ownerId, created_at: createdAt };

    db.prepare(
      `INSERT INTO plot_indicators
       (id, owner_id, plot_id, observed_date, crop, crop_stage_id, days_after_planting, rain_7d_mm, rain_status, weather_confidence, ndvi_range_json, peer_median_ndvi, vegetation_status, satellite_confidence, raw_data_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (plot_id, observed_date) DO UPDATE SET
         crop = excluded.crop,
         crop_stage_id = excluded.crop_stage_id,
         days_after_planting = excluded.days_after_planting,
         rain_7d_mm = excluded.rain_7d_mm,
         rain_status = excluded.rain_status,
         weather_confidence = excluded.weather_confidence,
         ndvi_range_json = excluded.ndvi_range_json,
         peer_median_ndvi = excluded.peer_median_ndvi,
         vegetation_status = excluded.vegetation_status,
         satellite_confidence = excluded.satellite_confidence,
         raw_data_json = excluded.raw_data_json`
    ).run(
      record.id,
      record.owner_id,
      record.plot_id,
      record.observed_date,
      record.crop,
      record.crop_stage_id,
      record.days_after_planting ?? null,
      record.rain_7d_mm ?? null,
      record.rain_status,
      record.weather_confidence,
      record.ndvi_range ? JSON.stringify(record.ndvi_range) : null,
      record.peer_median_ndvi ?? null,
      record.vegetation_status,
      record.satellite_confidence,
      JSON.stringify(record.raw_data || {}),
      record.created_at
    );
    return record;
  }

  async listChannelLinks(ownerId: string, plotId?: string): Promise<ChannelLink[]> {
    const db = getDb();
    const rows = (
      plotId
        ? db
            .prepare(
              "SELECT * FROM channel_links WHERE owner_id = ? AND plot_id = ? ORDER BY created_at DESC"
            )
            .all(ownerId, plotId)
        : db
            .prepare("SELECT * FROM channel_links WHERE owner_id = ? ORDER BY created_at DESC")
            .all(ownerId)
    ) as SqlRow[];
    return rows.map((row) => ({
      id: String(row.id),
      owner_id: String(row.owner_id),
      farmer_id: String(row.farmer_id),
      plot_id: String(row.plot_id),
      channel: row.channel as ChannelKind,
      phone_e164: String(row.phone_e164),
      external_user_id: row.external_user_id ? String(row.external_user_id) : null,
      language: String(row.language) as Language,
      status: row.status as ChannelLinkStatus,
      opted_in_at: row.opted_in_at ? String(row.opted_in_at) : null,
      opted_out_at: row.opted_out_at ? String(row.opted_out_at) : null,
      created_at: String(row.created_at),
    }));
  }

  async createOrUpdateChannelLink(
    ownerId: string,
    input: {
      farmer_id: string;
      plot_id: string;
      channel: ChannelKind;
      phone_e164: string;
      external_user_id: string | null;
      language: Language;
      status: ChannelLinkStatus;
    }
  ): Promise<ChannelLink> {
    const db = getDb();
    this.assertPlotOwner(db, ownerId, input.plot_id);
    const existing = db
      .prepare(
        `SELECT * FROM channel_links
         WHERE owner_id = ? AND plot_id = ? AND channel = ? AND phone_e164 = ?
         LIMIT 1`
      )
      .get(ownerId, input.plot_id, input.channel, input.phone_e164) as SqlRow | undefined;

    const now = new Date().toISOString();
    const record: ChannelLink = {
      id: existing ? String(existing.id) : crypto.randomUUID(),
      owner_id: ownerId,
      farmer_id: input.farmer_id,
      plot_id: input.plot_id,
      channel: input.channel,
      phone_e164: input.phone_e164,
      external_user_id:
        input.external_user_id ??
        (existing?.external_user_id ? String(existing.external_user_id) : null),
      language: input.language,
      status: input.status,
      opted_in_at:
        input.status === "opted_in"
          ? now
          : existing?.opted_in_at
            ? String(existing.opted_in_at)
            : null,
      opted_out_at: input.status === "opted_out" ? now : null,
      created_at: existing ? String(existing.created_at) : now,
    };

    if (existing) {
      db.prepare(
        `UPDATE channel_links
         SET external_user_id = ?, language = ?, status = ?, opted_in_at = ?, opted_out_at = ?
         WHERE id = ? AND owner_id = ?`
      ).run(
        record.external_user_id,
        record.language,
        record.status,
        record.opted_in_at,
        record.opted_out_at,
        record.id,
        ownerId
      );
    } else {
      db.prepare(
        `INSERT INTO channel_links
         (id, owner_id, farmer_id, plot_id, channel, phone_e164, external_user_id, language, status, opted_in_at, opted_out_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        record.id,
        record.owner_id,
        record.farmer_id,
        record.plot_id,
        record.channel,
        record.phone_e164,
        record.external_user_id,
        record.language,
        record.status,
        record.opted_in_at,
        record.opted_out_at,
        record.created_at
      );
    }
    return record;
  }

  async updateChannelLinkStatus(
    ownerId: string,
    linkId: string,
    status: ChannelLinkStatus,
    externalUserId?: string | null
  ): Promise<ChannelLink | null> {
    const db = getDb();
    const existing = db
      .prepare("SELECT * FROM channel_links WHERE id = ? AND owner_id = ? LIMIT 1")
      .get(linkId, ownerId) as SqlRow | undefined;
    if (!existing) return null;

    const now = new Date().toISOString();
    const nextExt =
      externalUserId !== undefined
        ? externalUserId
        : existing.external_user_id
          ? String(existing.external_user_id)
          : null;
    const optedInAt =
      status === "opted_in"
        ? now
        : existing.opted_in_at
          ? String(existing.opted_in_at)
          : null;
    const optedOutAt =
      status === "opted_out"
        ? now
        : status === "opted_in"
          ? null
          : existing.opted_out_at
            ? String(existing.opted_out_at)
            : null;

    db.prepare(
      `UPDATE channel_links
       SET status = ?, external_user_id = ?, opted_in_at = ?, opted_out_at = ?
       WHERE id = ? AND owner_id = ?`
    ).run(status, nextExt, optedInAt, optedOutAt, linkId, ownerId);

    return {
      id: String(existing.id),
      owner_id: String(existing.owner_id),
      farmer_id: String(existing.farmer_id),
      plot_id: String(existing.plot_id),
      channel: existing.channel as ChannelKind,
      phone_e164: String(existing.phone_e164),
      external_user_id: nextExt,
      language: String(existing.language) as Language,
      status,
      opted_in_at: optedInAt,
      opted_out_at: optedOutAt,
      created_at: String(existing.created_at),
    };
  }

  async findChannelLinkByEndpoint(
    channel: ChannelKind,
    phoneOrExternalId: string
  ): Promise<ChannelLink | null> {
    const db = getDb();
    const target = phoneOrExternalId.trim();
    const row = db
      .prepare(
        `SELECT * FROM channel_links
         WHERE channel = ? AND (phone_e164 = ? OR external_user_id = ?)
         LIMIT 1`
      )
      .get(channel, target, target) as SqlRow | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      owner_id: String(row.owner_id),
      farmer_id: String(row.farmer_id),
      plot_id: String(row.plot_id),
      channel: row.channel as ChannelKind,
      phone_e164: String(row.phone_e164),
      external_user_id: row.external_user_id ? String(row.external_user_id) : null,
      language: String(row.language) as Language,
      status: row.status as ChannelLinkStatus,
      opted_in_at: row.opted_in_at ? String(row.opted_in_at) : null,
      opted_out_at: row.opted_out_at ? String(row.opted_out_at) : null,
      created_at: String(row.created_at),
    };
  }

  async getChannelSession(
    ownerId: string,
    channelLinkId: string
  ): Promise<ChannelSession | null> {
    const db = getDb();
    const row = db
      .prepare(
        "SELECT * FROM channel_sessions WHERE owner_id = ? AND channel_link_id = ? LIMIT 1"
      )
      .get(ownerId, channelLinkId) as SqlRow | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      owner_id: String(row.owner_id),
      channel_link_id: String(row.channel_link_id),
      plot_id: String(row.plot_id),
      step: row.step as ChannelSession["step"],
      pending_value:
        row.pending_value === null || row.pending_value === undefined
          ? null
          : Number(row.pending_value),
      draft_data: parseJson<ChannelSession["draft_data"]>(row.draft_data_json, {}),
      updated_at: String(row.updated_at),
    };
  }

  async saveChannelSession(
    ownerId: string,
    input: Omit<ChannelSession, "id" | "owner_id" | "updated_at">
  ): Promise<ChannelSession> {
    const db = getDb();
    const existing = await this.getChannelSession(ownerId, input.channel_link_id);
    const updatedAt = new Date().toISOString();
    const record: ChannelSession = {
      ...input,
      id: existing ? existing.id : crypto.randomUUID(),
      owner_id: ownerId,
      updated_at: updatedAt,
    };
    if (existing) {
      db.prepare(
        `UPDATE channel_sessions
         SET plot_id = ?, step = ?, pending_value = ?, draft_data_json = ?, updated_at = ?
         WHERE id = ? AND owner_id = ?`
      ).run(
        record.plot_id,
        record.step,
        record.pending_value ?? null,
        JSON.stringify(record.draft_data || {}),
        record.updated_at,
        record.id,
        ownerId
      );
    } else {
      db.prepare(
        `INSERT INTO channel_sessions (id, owner_id, channel_link_id, plot_id, step, pending_value, draft_data_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        record.id,
        record.owner_id,
        record.channel_link_id,
        record.plot_id,
        record.step,
        record.pending_value ?? null,
        JSON.stringify(record.draft_data || {}),
        record.updated_at
      );
    }
    return record;
  }

  async addChannelLog(
    ownerId: string,
    input: Omit<ChannelLog, "id" | "owner_id" | "created_at">
  ): Promise<ChannelLog> {
    const db = getDb();
    const record: ChannelLog = {
      ...input,
      id: crypto.randomUUID(),
      owner_id: ownerId,
      created_at: new Date().toISOString(),
    };
    db.prepare(
      `INSERT INTO channel_logs (id, owner_id, plot_id, channel, direction, message_text, audio_path, units_used, unit_kind, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      record.id,
      record.owner_id,
      record.plot_id,
      record.channel,
      record.direction,
      record.message_text,
      record.audio_path ?? null,
      record.units_used,
      record.unit_kind,
      record.created_at
    );
    return record;
  }

  async listChannelLogs(ownerId: string, limit = 50): Promise<ChannelLog[]> {
    const db = getDb();
    const rows = db
      .prepare(
        "SELECT * FROM channel_logs WHERE owner_id = ? ORDER BY created_at DESC LIMIT ?"
      )
      .all(ownerId, limit) as SqlRow[];
    return rows.map((row) => ({
      id: String(row.id),
      owner_id: String(row.owner_id),
      plot_id: String(row.plot_id),
      channel: row.channel as ChannelKind,
      direction: row.direction as ChannelLog["direction"],
      message_text: String(row.message_text),
      audio_path: row.audio_path ? String(row.audio_path) : null,
      units_used: Number(row.units_used),
      unit_kind: row.unit_kind as ChannelLog["unit_kind"],
      created_at: String(row.created_at),
    }));
  }

  async listOrganizations(
    userId: string
  ): Promise<Array<Organization & { my_role: OrgMemberRole }>> {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT o.*, m.role AS my_role
         FROM organization_members m
         JOIN organizations o ON o.id = m.org_id
         WHERE m.user_id = ?`
      )
      .all(userId) as SqlRow[];
    return rows.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      org_type: row.org_type as OrgType,
      region_or_woreda: String(row.region_or_woreda || ""),
      created_by: String(row.created_by),
      created_at: String(row.created_at),
      my_role: row.my_role as OrgMemberRole,
    }));
  }

  async createOrganization(
    userId: string,
    input: { name: string; org_type: OrgType; region_or_woreda: string }
  ): Promise<Organization> {
    const db = getDb();
    const userRow = db
      .prepare("SELECT email, full_name FROM users WHERE id = ? LIMIT 1")
      .get(userId) as SqlRow | undefined;
    const now = new Date().toISOString();
    const org: Organization = {
      id: crypto.randomUUID(),
      name: input.name,
      org_type: input.org_type,
      region_or_woreda: input.region_or_woreda,
      created_by: userId,
      created_at: now,
    };
    withTransaction(db, () => {
      db.prepare(
        `INSERT INTO organizations (id, name, org_type, region_or_woreda, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(org.id, org.name, org.org_type, org.region_or_woreda, org.created_by, org.created_at);
      db.prepare(
        `INSERT INTO organization_members (id, org_id, user_id, user_email, user_name, role, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        org.id,
        userId,
        userRow?.email ? String(userRow.email) : null,
        userRow?.full_name ? String(userRow.full_name) : null,
        "admin",
        now
      );
    });
    return org;
  }

  async getOrgMembership(userId: string, orgId: string): Promise<OrganizationMember | null> {
    const db = getDb();
    const row = db
      .prepare("SELECT * FROM organization_members WHERE org_id = ? AND user_id = ? LIMIT 1")
      .get(orgId, userId) as SqlRow | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      org_id: String(row.org_id),
      user_id: String(row.user_id),
      user_email: row.user_email ? String(row.user_email) : undefined,
      user_name: row.user_name ? String(row.user_name) : undefined,
      role: row.role as OrgMemberRole,
      created_at: String(row.created_at),
    };
  }

  async listOrgMembers(userId: string, orgId: string): Promise<OrganizationMember[]> {
    const db = getDb();
    const caller = await this.getOrgMembership(userId, orgId);
    if (!caller) return [];
    const rows = (
      caller.role === "member"
        ? db
            .prepare("SELECT * FROM organization_members WHERE org_id = ? AND user_id = ?")
            .all(orgId, userId)
        : db.prepare("SELECT * FROM organization_members WHERE org_id = ?").all(orgId)
    ) as SqlRow[];
    return rows.map((row) => ({
      id: String(row.id),
      org_id: String(row.org_id),
      user_id: String(row.user_id),
      user_email: row.user_email ? String(row.user_email) : undefined,
      user_name: row.user_name ? String(row.user_name) : undefined,
      role: row.role as OrgMemberRole,
      created_at: String(row.created_at),
    }));
  }

  async addOrgMemberByEmail(
    adminUserId: string,
    orgId: string,
    email: string,
    role: OrgMemberRole
  ): Promise<OrganizationMember> {
    const db = getDb();
    const caller = await this.getOrgMembership(adminUserId, orgId);
    if (!caller || caller.role !== "admin") {
      throw new Error("Only organization admins can manage members");
    }
    const targetUser = await findLocalUserByEmail(email);
    if (!targetUser) {
      throw new Error("User account with this email was not found");
    }
    const existing = await this.getOrgMembership(targetUser.id, orgId);
    const record: OrganizationMember = {
      id: existing ? existing.id : crypto.randomUUID(),
      org_id: orgId,
      user_id: targetUser.id,
      user_email: targetUser.email,
      user_name: targetUser.full_name,
      role,
      created_at: existing ? existing.created_at : new Date().toISOString(),
    };
    db.prepare(
      `INSERT INTO organization_members (id, org_id, user_id, user_email, user_name, role, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (org_id, user_id) DO UPDATE SET
         user_email = excluded.user_email,
         user_name = excluded.user_name,
         role = excluded.role`
    ).run(
      record.id,
      record.org_id,
      record.user_id,
      record.user_email ?? null,
      record.user_name ?? null,
      record.role,
      record.created_at
    );
    return record;
  }

  async getOrgScopedData(userId: string, orgId: string) {
    const db = getDb();
    const orgRow = db
      .prepare("SELECT * FROM organizations WHERE id = ? LIMIT 1")
      .get(orgId) as SqlRow | undefined;
    const membership = await this.getOrgMembership(userId, orgId);
    if (!orgRow || !membership) return null;

    const organization: Organization = {
      id: String(orgRow.id),
      name: String(orgRow.name),
      org_type: orgRow.org_type as OrgType,
      region_or_woreda: String(orgRow.region_or_woreda || ""),
      created_by: String(orgRow.created_by),
      created_at: String(orgRow.created_at),
    };

    const plotRows = db
      .prepare(
        `SELECT p.*, f.name AS joined_farmer_name, f.village_or_woreda AS joined_village, f.org_consent_at AS farmer_org_consent_at
         FROM plots p
         LEFT JOIN farmers f ON f.id = p.farmer_id
         WHERE p.org_id = ?
         ORDER BY p.created_at DESC`
      )
      .all(orgId) as SqlRow[];

    const plots: Plot[] = [];
    for (const row of plotRows) {
      const plotOwnerId = String(row.owner_id);
      if (membership.role === "member" && plotOwnerId !== userId) continue;
      if (
        membership.role !== "member" &&
        plotOwnerId !== userId &&
        !row.farmer_org_consent_at
      ) {
        continue;
      }
      plots.push(mapPlotRow(row));
    }

    if (plots.length === 0) {
      return { organization, myRole: membership.role, plots: [], harvests: [], farmers: [] };
    }

    const plotIds = plots.map((p) => p.id);
    const farmerIds = Array.from(new Set(plots.map((p) => p.farmer_id)));
    const plotPlaceholders = plotIds.map(() => "?").join(",");
    const farmerPlaceholders = farmerIds.map(() => "?").join(",");

    const harvestRows = db
      .prepare(`SELECT * FROM harvest_records WHERE plot_id IN (${plotPlaceholders})`)
      .all(...plotIds) as SqlRow[];
    const farmerRows = db
      .prepare(`SELECT * FROM farmers WHERE id IN (${farmerPlaceholders})`)
      .all(...farmerIds) as SqlRow[];

    return {
      organization,
      myRole: membership.role,
      plots,
      harvests: harvestRows.map(mapHarvestRow),
      farmers: farmerRows.map(mapFarmerRow),
    };
  }

  async getFarmerScopedData(userId: string, farmerId: string) {
    const db = getDb();
    const fRow = db
      .prepare("SELECT * FROM farmers WHERE id = ? LIMIT 1")
      .get(farmerId) as SqlRow | undefined;
    if (!fRow) return null;
    const farmer = mapFarmerRow(fRow);

    let allowed = farmer.owner_id === userId;
    if (!allowed && farmer.org_id && farmer.org_consent_at) {
      const m = await this.getOrgMembership(userId, farmer.org_id);
      if (m && (m.role === "admin" || m.role === "agent")) {
        allowed = true;
      }
    }
    if (!allowed) return null;

    const plotRows = db
      .prepare("SELECT * FROM plots WHERE farmer_id = ? ORDER BY created_at DESC")
      .all(farmerId) as SqlRow[];
    const plots = plotRows.map(mapPlotRow);
    if (plots.length === 0) return { farmer, plots: [], harvests: [] };

    const plotIds = plots.map((p) => p.id);
    const placeholders = plotIds.map(() => "?").join(",");
    const harvestRows = db
      .prepare(`SELECT * FROM harvest_records WHERE plot_id IN (${placeholders})`)
      .all(...plotIds) as SqlRow[];

    return {
      farmer,
      plots,
      harvests: harvestRows.map(mapHarvestRow),
    };
  }

  async listPredictionLogs(ownerId: string, plotId: string): Promise<PredictionLog[]> {
    const db = getDb();
    const rows = db
      .prepare(
        "SELECT * FROM prediction_logs WHERE owner_id = ? AND plot_id = ? ORDER BY created_at DESC"
      )
      .all(ownerId, plotId) as SqlRow[];
    return rows.map((row) => ({
      id: String(row.id),
      owner_id: String(row.owner_id),
      plot_id: String(row.plot_id),
      plan_id: row.plan_id ? String(row.plan_id) : null,
      season: row.season as Season,
      year: Number(row.year),
      crop: String(row.crop),
      model_version: String(row.model_version),
      is_baseline: Boolean(row.is_baseline),
      yield_range_q: parseJson<[number, number]>(row.yield_range_q_json, [0, 0]),
      profit_range_etb: parseNullableJson<[number, number]>(row.profit_range_etb_json),
      confidence: row.confidence as PredictionLog["confidence"],
      reasons: parseJson<string[]>(row.reasons_json, []),
      estimated_at: String(row.estimated_at),
      actual_harvest_id: row.actual_harvest_id ? String(row.actual_harvest_id) : null,
      actual_yield_q:
        row.actual_yield_q === null || row.actual_yield_q === undefined
          ? null
          : Number(row.actual_yield_q),
      created_at: String(row.created_at),
    }));
  }

  async addPredictionLog(
    ownerId: string,
    input: Omit<PredictionLog, "id" | "owner_id" | "created_at">
  ): Promise<PredictionLog> {
    const db = getDb();
    const record: PredictionLog = {
      ...input,
      id: crypto.randomUUID(),
      owner_id: ownerId,
      created_at: new Date().toISOString(),
    };
    db.prepare(
      `INSERT INTO prediction_logs
       (id, owner_id, plot_id, plan_id, season, year, crop, model_version, is_baseline, yield_range_q_json, profit_range_etb_json, confidence, reasons_json, estimated_at, actual_harvest_id, actual_yield_q, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      record.id,
      record.owner_id,
      record.plot_id,
      record.plan_id ?? null,
      record.season,
      record.year,
      record.crop,
      record.model_version,
      record.is_baseline ? 1 : 0,
      JSON.stringify(record.yield_range_q),
      record.profit_range_etb ? JSON.stringify(record.profit_range_etb) : null,
      record.confidence,
      JSON.stringify(record.reasons),
      record.estimated_at,
      record.actual_harvest_id ?? null,
      record.actual_yield_q ?? null,
      record.created_at
    );
    return record;
  }

  async linkPredictionToHarvest(
    ownerId: string,
    plotId: string,
    season: Season,
    year: number,
    harvestId: string,
    actualYieldQ: number
  ): Promise<void> {
    const db = getDb();
    db.prepare(
      `UPDATE prediction_logs
       SET actual_harvest_id = ?, actual_yield_q = ?
       WHERE owner_id = ? AND plot_id = ? AND season = ? AND year = ? AND actual_harvest_id IS NULL`
    ).run(harvestId, actualYieldQ, ownerId, plotId, season, year);
  }

  async listSoilCalibrations(ownerId: string, plotId: string): Promise<SoilCalibration[]> {
    const db = getDb();
    const rows = db
      .prepare(
        "SELECT * FROM soil_calibrations WHERE owner_id = ? AND plot_id = ? ORDER BY measured_at DESC"
      )
      .all(ownerId, plotId) as SqlRow[];
    return rows.map((row) => ({
      id: String(row.id),
      owner_id: String(row.owner_id),
      plot_id: String(row.plot_id),
      source_type: row.source_type as SoilCalibration["source_type"],
      measured_at: String(row.measured_at),
      ph: row.ph === null || row.ph === undefined ? null : Number(row.ph),
      organic_carbon:
        row.organic_carbon === null || row.organic_carbon === undefined
          ? null
          : Number(row.organic_carbon),
      nitrogen:
        row.nitrogen === null || row.nitrogen === undefined ? null : Number(row.nitrogen),
      phosphorus:
        row.phosphorus === null || row.phosphorus === undefined ? null : Number(row.phosphorus),
      potassium:
        row.potassium === null || row.potassium === undefined ? null : Number(row.potassium),
      texture: row.texture ? String(row.texture) : null,
      provider_snapshot_id: row.provider_snapshot_id ? String(row.provider_snapshot_id) : null,
      comparison_deltas: parseJson<SoilCalibration["comparison_deltas"]>(
        row.comparison_deltas_json,
        {}
      ),
      notes: String(row.notes || ""),
      created_at: String(row.created_at),
    }));
  }

  async addSoilCalibration(
    ownerId: string,
    input: Omit<SoilCalibration, "id" | "owner_id" | "created_at">
  ): Promise<SoilCalibration> {
    const db = getDb();
    this.assertPlotOwner(db, ownerId, input.plot_id);
    const record: SoilCalibration = {
      ...input,
      id: crypto.randomUUID(),
      owner_id: ownerId,
      created_at: new Date().toISOString(),
    };
    db.prepare(
      `INSERT INTO soil_calibrations
       (id, owner_id, plot_id, source_type, measured_at, ph, organic_carbon, nitrogen, phosphorus, potassium, texture, provider_snapshot_id, comparison_deltas_json, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      record.id,
      record.owner_id,
      record.plot_id,
      record.source_type,
      record.measured_at,
      record.ph ?? null,
      record.organic_carbon ?? null,
      record.nitrogen ?? null,
      record.phosphorus ?? null,
      record.potassium ?? null,
      record.texture ?? null,
      record.provider_snapshot_id ?? null,
      JSON.stringify(record.comparison_deltas),
      record.notes,
      record.created_at
    );
    return record;
  }

  async listLearningDataset(ownerId: string) {
    const db = getDb();
    const plots = await this.listPlots(ownerId);
    if (plots.length === 0) {
      return {
        plots: [],
        harvests: [],
        snapshots: [],
        indicators: [],
        activities: [],
        calibrations: [],
      };
    }
    const plotIds = plots.map((p) => p.id);
    const placeholders = plotIds.map(() => "?").join(",");

    const harvests = (
      db
        .prepare(`SELECT * FROM harvest_records WHERE plot_id IN (${placeholders})`)
        .all(...plotIds) as SqlRow[]
    ).map(mapHarvestRow);
    const snapshots = (
      db
        .prepare(`SELECT * FROM soil_snapshots WHERE plot_id IN (${placeholders})`)
        .all(...plotIds) as SqlRow[]
    ).map(mapSnapshotRow);
    const indicators = (
      db
        .prepare(`SELECT * FROM plot_indicators WHERE plot_id IN (${placeholders})`)
        .all(...plotIds) as SqlRow[]
    ).map(mapIndicatorRow);
    const activities = (
      db
        .prepare(`SELECT * FROM season_activities WHERE plot_id IN (${placeholders})`)
        .all(...plotIds) as SqlRow[]
    ).map(mapActivityRow);
    const calRows = db
      .prepare(`SELECT * FROM soil_calibrations WHERE plot_id IN (${placeholders})`)
      .all(...plotIds) as SqlRow[];
    const calibrations: SoilCalibration[] = calRows.map((row) => ({
      id: String(row.id),
      owner_id: String(row.owner_id),
      plot_id: String(row.plot_id),
      source_type: row.source_type as SoilCalibration["source_type"],
      measured_at: String(row.measured_at),
      ph: row.ph === null || row.ph === undefined ? null : Number(row.ph),
      organic_carbon:
        row.organic_carbon === null || row.organic_carbon === undefined
          ? null
          : Number(row.organic_carbon),
      nitrogen:
        row.nitrogen === null || row.nitrogen === undefined ? null : Number(row.nitrogen),
      phosphorus:
        row.phosphorus === null || row.phosphorus === undefined ? null : Number(row.phosphorus),
      potassium:
        row.potassium === null || row.potassium === undefined ? null : Number(row.potassium),
      texture: row.texture ? String(row.texture) : null,
      provider_snapshot_id: row.provider_snapshot_id ? String(row.provider_snapshot_id) : null,
      comparison_deltas: parseJson<SoilCalibration["comparison_deltas"]>(
        row.comparison_deltas_json,
        {}
      ),
      notes: String(row.notes || ""),
      created_at: String(row.created_at),
    }));

    return { plots, harvests, snapshots, indicators, activities, calibrations };
  }

  async listConsentGrants(ownerId: string, farmerId?: string): Promise<ConsentGrant[]> {
    const db = getDb();
    const rows = (
      farmerId
        ? db
            .prepare(
              `SELECT g.*, f.name AS joined_farmer_name
               FROM consent_grants g
               LEFT JOIN farmers f ON f.id = g.farmer_id
               WHERE g.owner_id = ? AND g.farmer_id = ?
               ORDER BY g.created_at DESC`
            )
            .all(ownerId, farmerId)
        : db
            .prepare(
              `SELECT g.*, f.name AS joined_farmer_name
               FROM consent_grants g
               LEFT JOIN farmers f ON f.id = g.farmer_id
               WHERE g.owner_id = ?
               ORDER BY g.created_at DESC`
            )
            .all(ownerId)
    ) as SqlRow[];
    return rows.map(mapConsentGrantRow);
  }

  async createConsentGrant(
    ownerId: string,
    input: {
      farmer_id: string;
      partner_email: string;
      partner_name: string;
      partner_kind: ConsentGrant["partner_kind"];
      scopes: ConsentScope[];
      consent_language: Language;
      consent_text: string;
      consent_version?: string;
      consent_purpose?: string;
      consent_actor?: string;
      expires_at: string;
    }
  ): Promise<ConsentGrant> {
    const db = getDb();
    const farmerRow = db
      .prepare("SELECT * FROM farmers WHERE id = ? AND owner_id = ? LIMIT 1")
      .get(input.farmer_id, ownerId) as SqlRow | undefined;
    if (!farmerRow) throw new Error("Farmer not found");
    const farmer = mapFarmerRow(farmerRow);

    const partnerEmailLower = input.partner_email.trim().toLowerCase();
    const partnerRow = db
      .prepare("SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND role = 'partner' LIMIT 1")
      .get(partnerEmailLower) as SqlRow | undefined;

    const now = new Date().toISOString();
    const grant: ConsentGrant = {
      id: crypto.randomUUID(),
      owner_id: ownerId,
      farmer_id: farmer.id,
      farmer_name: farmer.name,
      partner_user_id: partnerRow ? String(partnerRow.id) : null,
      partner_email: partnerEmailLower,
      partner_name: input.partner_name,
      partner_kind: input.partner_kind,
      scopes: input.scopes,
      consent_language: input.consent_language,
      consent_text: input.consent_text,
      consent_version: input.consent_version || "pilot-v1",
      consent_purpose: input.consent_purpose || "partner_read_only_sharing",
      consent_actor: input.consent_actor || "",
      granted_at: now,
      expires_at: input.expires_at,
      revoked_at: null,
      created_at: now,
    };

    db.prepare(
      `INSERT INTO consent_grants
       (id, owner_id, farmer_id, partner_user_id, partner_email, partner_name, partner_kind, scopes_json, consent_language, consent_text, consent_version, consent_purpose, consent_actor, granted_at, expires_at, revoked_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      grant.id,
      grant.owner_id,
      grant.farmer_id,
      grant.partner_user_id,
      grant.partner_email,
      grant.partner_name,
      grant.partner_kind,
      JSON.stringify(grant.scopes),
      grant.consent_language,
      grant.consent_text,
      grant.consent_version ?? "pilot-v1",
      grant.consent_purpose ?? "partner_read_only_sharing",
      grant.consent_actor ?? "",
      grant.granted_at,
      grant.expires_at,
      grant.revoked_at,
      grant.created_at
    );
    return grant;
  }

  async revokeConsentGrant(ownerId: string, grantId: string): Promise<ConsentGrant | null> {
    const db = getDb();
    const row = db
      .prepare(
        `SELECT g.*, f.name AS joined_farmer_name
         FROM consent_grants g
         LEFT JOIN farmers f ON f.id = g.farmer_id
         WHERE g.id = ? AND g.owner_id = ?
         LIMIT 1`
      )
      .get(grantId, ownerId) as SqlRow | undefined;
    if (!row) return null;
    const grant = mapConsentGrantRow(row);
    if (!grant.revoked_at) {
      grant.revoked_at = new Date().toISOString();
      db.prepare("UPDATE consent_grants SET revoked_at = ? WHERE id = ? AND owner_id = ?").run(
        grant.revoked_at,
        grantId,
        ownerId
      );
    }
    return grant;
  }

  async getConsentGrantPublicById(grantId: string) {
    const db = getDb();
    const grantRow = db
      .prepare(
        `SELECT g.*, f.name AS joined_farmer_name
         FROM consent_grants g
         LEFT JOIN farmers f ON f.id = g.farmer_id
         WHERE g.id = ?
         LIMIT 1`
      )
      .get(grantId) as SqlRow | undefined;
    if (!grantRow) return null;
    const grant = mapConsentGrantRow(grantRow);

    const farmerRow = db
      .prepare("SELECT * FROM farmers WHERE id = ? LIMIT 1")
      .get(grant.farmer_id) as SqlRow | undefined;
    if (!farmerRow) return null;
    const farmer = mapFarmerRow(farmerRow);

    const plotRows = db
      .prepare("SELECT * FROM plots WHERE farmer_id = ? AND owner_id = ?")
      .all(farmer.id, grant.owner_id) as SqlRow[];
    const plots = plotRows.map(mapPlotRow);
    if (plots.length === 0) {
      return { grant, farmer, plots: [], harvests: [], activities: [] };
    }

    const plotIds = plots.map((p) => p.id);
    const placeholders = plotIds.map(() => "?").join(",");
    const harvests = (
      db
        .prepare(`SELECT * FROM harvest_records WHERE plot_id IN (${placeholders})`)
        .all(...plotIds) as SqlRow[]
    ).map(mapHarvestRow);
    const activities = (
      db
        .prepare(`SELECT * FROM season_activities WHERE plot_id IN (${placeholders})`)
        .all(...plotIds) as SqlRow[]
    ).map(mapActivityRow);

    return { grant, farmer, plots, harvests, activities };
  }

  async listConsentAuditLogs(ownerId: string, grantId?: string): Promise<ConsentAuditLog[]> {
    const db = getDb();
    const rows = (
      grantId
        ? db
            .prepare(
              "SELECT * FROM consent_audit_logs WHERE owner_id = ? AND grant_id = ? ORDER BY created_at DESC"
            )
            .all(ownerId, grantId)
        : db
            .prepare(
              "SELECT * FROM consent_audit_logs WHERE owner_id = ? ORDER BY created_at DESC"
            )
            .all(ownerId)
    ) as SqlRow[];
    return rows.map((row) => ({
      id: String(row.id),
      owner_id: String(row.owner_id),
      grant_id: String(row.grant_id),
      farmer_id: String(row.farmer_id),
      actor_id: row.actor_id ? String(row.actor_id) : null,
      actor_email: String(row.actor_email),
      action: row.action as ConsentAuditAction,
      scopes_accessed: parseJson<ConsentScope[]>(row.scopes_accessed_json, []),
      channel: String(row.channel || "app"),
      note: String(row.note || ""),
      created_at: String(row.created_at),
    }));
  }

  async addConsentAuditLog(input: {
    owner_id: string;
    grant_id: string;
    farmer_id: string;
    actor_id: string | null;
    actor_email: string;
    action: ConsentAuditAction;
    scopes_accessed: ConsentScope[];
    channel: string;
    note?: string;
  }): Promise<ConsentAuditLog> {
    const db = getDb();
    const entry: ConsentAuditLog = {
      id: crypto.randomUUID(),
      owner_id: input.owner_id,
      grant_id: input.grant_id,
      farmer_id: input.farmer_id,
      actor_id: input.actor_id,
      actor_email: input.actor_email,
      action: input.action,
      scopes_accessed: input.scopes_accessed,
      channel: input.channel,
      note: input.note || "",
      created_at: new Date().toISOString(),
    };
    db.prepare(
      `INSERT INTO consent_audit_logs
       (id, owner_id, grant_id, farmer_id, actor_id, actor_email, action, scopes_accessed_json, channel, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      entry.id,
      entry.owner_id,
      entry.grant_id,
      entry.farmer_id,
      entry.actor_id,
      entry.actor_email,
      entry.action,
      JSON.stringify(entry.scopes_accessed),
      entry.channel,
      entry.note,
      entry.created_at
    );
    return entry;
  }

  async listPartnerGrantedData(partnerUserId: string, partnerEmail: string) {
    const db = getDb();
    const nowIso = new Date().toISOString();
    const emailLower = partnerEmail.trim().toLowerCase();
    const grantRows = db
      .prepare(
        `SELECT g.*, f.name AS joined_farmer_name
         FROM consent_grants g
         LEFT JOIN farmers f ON f.id = g.farmer_id
         WHERE (g.partner_user_id = ? OR LOWER(g.partner_email) = ?)
           AND g.revoked_at IS NULL
           AND g.expires_at > ?
         ORDER BY g.created_at DESC`
      )
      .all(partnerUserId, emailLower, nowIso) as SqlRow[];

    const out: Array<{
      grant: ConsentGrant;
      farmer: Farmer;
      plots: Plot[];
      harvests: HarvestRecord[];
      activities: SeasonActivity[];
    }> = [];

    for (const row of grantRows) {
      const loaded = await this.getConsentGrantPublicById(String(row.id));
      if (loaded) out.push(loaded);
    }
    return out;
  }

  async updateProfileLanguage(userId: string, language: Language): Promise<void> {
    const db = getDb();
    db.prepare("UPDATE users SET language = ? WHERE id = ?").run(language, userId);
  }

  async createPlotAtomic(
    ownerId: string,
    input: {
      idempotency_key?: string;
      farmer_id?: string;
      new_farmer?: {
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
      };
      name: string;
      geometry: PlotGeometry;
      area_ha: number;
      last_crop: string;
      inputs_used: string;
      problems: string;
      photo_storage_path?: string;
      voice_answers?: Array<{
        question_key: "last_crop" | "inputs_used" | "problems";
        storage_path?: string;
        transcript?: string;
      }>;
    }
  ): Promise<{ plot: Plot; deduplicated: boolean }> {
    const db = getDb();
    let result: { plot: Plot; deduplicated: boolean } | null = null;
    const idemKey = input.idempotency_key?.trim() || "";

    withTransaction(db, () => {
      if (idemKey) {
        const existingRow = db
          .prepare(
            "SELECT resource_id FROM idempotency_keys WHERE owner_id = ? AND scope = ? AND key = ? LIMIT 1"
          )
          .get(ownerId, "create_plot", idemKey) as SqlRow | undefined;
        if (existingRow) {
          const existingPlotRow = db
            .prepare(
              `SELECT p.*, f.name AS joined_farmer_name, f.village_or_woreda AS joined_village
               FROM plots p
               LEFT JOIN farmers f ON f.id = p.farmer_id AND f.owner_id = p.owner_id
               WHERE p.id = ? AND p.owner_id = ?
               LIMIT 1`
            )
            .get(String(existingRow.resource_id), ownerId) as SqlRow | undefined;
          if (existingPlotRow) {
            result = { plot: mapPlotRow(existingPlotRow), deduplicated: true };
            return;
          }
        }
      }

      const now = new Date().toISOString();
      let farmer: Farmer;
      let resolvedOrgId: string | null = null;

      if (input.farmer_id) {
        const fRow = db
          .prepare("SELECT * FROM farmers WHERE id = ? AND owner_id = ? LIMIT 1")
          .get(input.farmer_id, ownerId) as SqlRow | undefined;
        if (!fRow) throw new Error("Farmer not found or access denied");
        farmer = mapFarmerRow(fRow);
        resolvedOrgId = farmer.org_consent_at && farmer.org_id ? farmer.org_id : null;
      } else if (input.new_farmer) {
        const nf = input.new_farmer;
        const hasOrgConsent = Boolean(nf.org_id && nf.org_consent_at);
        farmer = {
          id: crypto.randomUUID(),
          owner_id: ownerId,
          name: nf.name,
          village_or_woreda: nf.village_or_woreda,
          consent_at: nf.consent_at,
          consent_version: nf.consent_version || "pilot-v1",
          consent_purpose: nf.consent_purpose || "plot_advisory_and_record_keeping",
          consent_actor: nf.consent_actor || "",
          org_id: nf.org_id ?? null,
          org_consent_at: nf.org_consent_at ?? null,
          org_consent_version: nf.org_consent_version ?? null,
          org_consent_purpose: nf.org_consent_purpose ?? null,
          org_consent_actor: nf.org_consent_actor ?? null,
          created_at: now,
        };
        db.prepare(
          `INSERT INTO farmers
           (id, owner_id, name, village_or_woreda, consent_at, consent_version, consent_purpose, consent_actor, org_id, org_consent_at, org_consent_version, org_consent_purpose, org_consent_actor, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          farmer.id,
          farmer.owner_id,
          farmer.name,
          farmer.village_or_woreda,
          farmer.consent_at,
          farmer.consent_version ?? "pilot-v1",
          farmer.consent_purpose ?? "plot_advisory_and_record_keeping",
          farmer.consent_actor ?? "",
          farmer.org_id ?? null,
          farmer.org_consent_at ?? null,
          farmer.org_consent_version ?? null,
          farmer.org_consent_purpose ?? null,
          farmer.org_consent_actor ?? null,
          farmer.created_at
        );
        resolvedOrgId = hasOrgConsent ? farmer.org_id ?? null : null;
      } else {
        throw new Error("Missing farmer");
      }

      const plot: Plot = {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        farmer_id: farmer.id,
        farmer_name: farmer.name,
        village_or_woreda: farmer.village_or_woreda,
        name: input.name,
        geometry: input.geometry,
        area_ha: input.area_ha,
        last_crop: input.last_crop,
        inputs_used: input.inputs_used,
        problems: input.problems,
        org_id: resolvedOrgId,
        created_at: now,
      };
      db.prepare(
        `INSERT INTO plots
         (id, owner_id, farmer_id, farmer_name, village_or_woreda, name, geometry_json, area_ha, last_crop, inputs_used, problems, org_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        plot.id,
        plot.owner_id,
        plot.farmer_id,
        plot.farmer_name ?? null,
        plot.village_or_woreda ?? null,
        plot.name,
        JSON.stringify(plot.geometry),
        plot.area_ha,
        plot.last_crop,
        plot.inputs_used,
        plot.problems,
        plot.org_id ?? null,
        plot.created_at
      );

      const insMedia = db.prepare(
        `INSERT INTO plot_media (id, owner_id, plot_id, kind, question_key, storage_path, transcript, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      if (input.photo_storage_path) {
        insMedia.run(
          crypto.randomUUID(),
          ownerId,
          plot.id,
          "soil_photo",
          null,
          input.photo_storage_path,
          null,
          now
        );
      }
      if (input.voice_answers) {
        for (const va of input.voice_answers) {
          if (va.storage_path || va.transcript) {
            insMedia.run(
              crypto.randomUUID(),
              ownerId,
              plot.id,
              "voice_answer",
              va.question_key,
              va.storage_path || "",
              va.transcript ?? null,
              now
            );
          }
        }
      }

      if (idemKey) {
        db.prepare(
          `INSERT INTO idempotency_keys (owner_id, scope, key, resource_id, created_at)
           VALUES (?, ?, ?, ?, ?)`
        ).run(ownerId, "create_plot", idemKey, plot.id, now);
      }

      result = { plot, deduplicated: false };
    });

    if (!result) throw new Error("Failed to create plot atomically");
    return result;
  }

  async addHarvestAtomic(
    ownerId: string,
    input: {
      idempotency_key?: string;
      plot_id: string;
      season: Season;
      year: number;
      crop: string;
      yield_quintal: number;
      total_cost_etb: number;
      price_etb_per_quintal: number;
      estimated_yield_quintal: number | null;
    }
  ): Promise<{ harvest: HarvestRecord; deduplicated: boolean }> {
    const db = getDb();
    let result: { harvest: HarvestRecord; deduplicated: boolean } | null = null;
    const idemKey = input.idempotency_key?.trim() || "";
    const scope = `record_harvest:${input.plot_id}`;

    withTransaction(db, () => {
      this.assertPlotOwner(db, ownerId, input.plot_id);

      if (idemKey) {
        const existingRow = db
          .prepare(
            "SELECT resource_id FROM idempotency_keys WHERE owner_id = ? AND scope = ? AND key = ? LIMIT 1"
          )
          .get(ownerId, scope, idemKey) as SqlRow | undefined;
        if (existingRow) {
          const hRow = db
            .prepare("SELECT * FROM harvest_records WHERE id = ? AND owner_id = ? LIMIT 1")
            .get(String(existingRow.resource_id), ownerId) as SqlRow | undefined;
          if (hRow) {
            result = { harvest: mapHarvestRow(hRow), deduplicated: true };
            return;
          }
        }
      }

      const now = new Date().toISOString();
      const record: HarvestRecord = {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        plot_id: input.plot_id,
        season: input.season,
        year: input.year,
        crop: input.crop,
        yield_quintal: input.yield_quintal,
        total_cost_etb: input.total_cost_etb,
        price_etb_per_quintal: input.price_etb_per_quintal,
        estimated_yield_quintal: input.estimated_yield_quintal,
        created_at: now,
      };
      db.prepare(
        `INSERT INTO harvest_records
         (id, owner_id, plot_id, season, year, crop, yield_quintal, total_cost_etb, price_etb_per_quintal, estimated_yield_quintal, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        record.id,
        record.owner_id,
        record.plot_id,
        record.season,
        record.year,
        record.crop,
        record.yield_quintal,
        record.total_cost_etb,
        record.price_etb_per_quintal,
        record.estimated_yield_quintal ?? null,
        record.created_at
      );

      db.prepare(
        `UPDATE prediction_logs
         SET actual_harvest_id = ?, actual_yield_q = ?
         WHERE owner_id = ? AND plot_id = ? AND season = ? AND year = ? AND actual_harvest_id IS NULL`
      ).run(record.id, record.yield_quintal, ownerId, record.plot_id, record.season, record.year);

      if (idemKey) {
        db.prepare(
          `INSERT INTO idempotency_keys (owner_id, scope, key, resource_id, created_at)
           VALUES (?, ?, ?, ?, ?)`
        ).run(ownerId, scope, idemKey, record.id, now);
      }

      result = { harvest: record, deduplicated: false };
    });

    if (!result) throw new Error("Failed to save harvest atomically");
    return result;
  }

  async tryClaimWebhookEvent(channel: ChannelKind, eventId: string): Promise<boolean> {
    const db = getDb();
    const res = db
      .prepare(
        "INSERT OR IGNORE INTO webhook_events (channel, event_id, created_at) VALUES (?, ?, ?)"
      )
      .run(channel, eventId, new Date().toISOString());
    return Number(res.changes) > 0;
  }

  async findIdempotentResource(
    ownerId: string,
    scope: string,
    key: string
  ): Promise<string | null> {
    const db = getDb();
    const row = db
      .prepare(
        "SELECT resource_id FROM idempotency_keys WHERE owner_id = ? AND scope = ? AND key = ? LIMIT 1"
      )
      .get(ownerId, scope, key) as SqlRow | undefined;
    return row ? String(row.resource_id) : null;
  }

  async saveIdempotentResource(
    ownerId: string,
    scope: string,
    key: string,
    resourceId: string
  ): Promise<void> {
    const db = getDb();
    db.prepare(
      `INSERT OR IGNORE INTO idempotency_keys (owner_id, scope, key, resource_id, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(ownerId, scope, key, resourceId, new Date().toISOString());
  }

  async auditNullOrgPlots() {
    const db = getDb();
    const totalRow = db.prepare("SELECT COUNT(*) AS cnt FROM plots").get() as { cnt: number };
    const nullRows = db
      .prepare("SELECT id FROM plots WHERE org_id IS NULL ORDER BY created_at DESC")
      .all() as SqlRow[];
    const unconsentedRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM plots p
         JOIN farmers f ON f.id = p.farmer_id
         WHERE p.org_id IS NOT NULL AND f.org_consent_at IS NULL`
      )
      .get() as { cnt: number };
    return {
      total_plots: Number(totalRow.cnt),
      null_org_plots: nullRows.length,
      unconsented_farmer_plots: Number(unconsentedRow.cnt),
      sample_null_plot_ids: nullRows.slice(0, 20).map((r) => String(r.id)),
    };
  }
}
