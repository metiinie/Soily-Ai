import crypto from "crypto";
import { promises as fs } from "fs";
import path from "path";
import type {
  ActivityType,
  AdviceFeedback,
  ChannelKind,
  ChannelLink,
  ChannelLinkStatus,
  ChannelLog,
  ChannelSession,
  Farmer,
  FeedbackScreen,
  HarvestRecord,
  Language,
  PhotoCues,
  Plot,
  PlotEvent,
  PlotGeometry,
  PlotIndicator,
  PlotMedia,
  PlotMessage,
  Role,
  Season,
  SeasonActivity,
  SeasonPlan,
  SoilSnapshot,
  UserProfile,
  WatchAlertType,
} from "../types";
import type { DataRepository } from "./repository";
import { SEED_FARMERS, SEED_PLOTS, SEED_SNAPSHOTS, SEED_USERS } from "./seed-data";

export interface StoredUser extends UserProfile {
  passwordHash: string;
}

interface LocalDbState {
  users: StoredUser[];
  farmers: Farmer[];
  plots: Plot[];
  plot_media: PlotMedia[];
  soil_snapshots: SoilSnapshot[];
  season_plans: SeasonPlan[];
  messages: PlotMessage[];
  harvest_records: HarvestRecord[];
  plot_events?: PlotEvent[];
  advice_feedback?: AdviceFeedback[];
  season_activities?: SeasonActivity[];
  plot_indicators?: PlotIndicator[];
  channel_links?: ChannelLink[];
  channel_sessions?: ChannelSession[];
  channel_logs?: ChannelLog[];
}

function getDataPaths() {
  const dataDir = process.env.SOILY_DATA_DIR || path.join(process.cwd(), ".soily-data");
  return {
    dataDir,
    dbFile: path.join(dataDir, "db.json"),
    mediaDir: path.join(dataDir, "private-media"),
  };
}

let writeQueue: Promise<void> = Promise.resolve();

function hashPassword(pw: string): string {
  return crypto.createHash("sha256").update(pw).digest("hex");
}

function createInitialDb(): LocalDbState {
  return {
    users: SEED_USERS.map(({ password, ...profile }) => ({
      ...profile,
      passwordHash: hashPassword(password),
    })),
    farmers: [...SEED_FARMERS],
    plots: [...SEED_PLOTS],
    plot_media: [],
    soil_snapshots: [...SEED_SNAPSHOTS],
    season_plans: [],
    messages: [],
    harvest_records: [],
    plot_events: [],
    advice_feedback: [],
    season_activities: [],
    plot_indicators: [],
    channel_links: [],
    channel_sessions: [],
    channel_logs: [],
  };
}

async function readDb(): Promise<LocalDbState> {
  const { dataDir, dbFile } = getDataPaths();
  await fs.mkdir(dataDir, { recursive: true });
  try {
    const raw = await fs.readFile(dbFile, "utf-8");
    return JSON.parse(raw) as LocalDbState;
  } catch {
    const initial = createInitialDb();
    await fs.writeFile(dbFile, JSON.stringify(initial, null, 2), "utf-8");
    return initial;
  }
}

async function mutateDb<T>(fn: (db: LocalDbState) => T | Promise<T>): Promise<T> {
  const next = writeQueue.then(async () => {
    const { dbFile } = getDataPaths();
    const db = await readDb();
    const result = await fn(db);
    await fs.writeFile(dbFile, JSON.stringify(db, null, 2), "utf-8");
    return result;
  });
  writeQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export async function findLocalUserByEmail(email: string): Promise<StoredUser | null> {
  const db = await readDb();
  return db.users.find((u) => u.email.toLowerCase() === email.toLowerCase()) || null;
}

export async function findLocalUserById(id: string): Promise<UserProfile | null> {
  const db = await readDb();
  const found = db.users.find((u) => u.id === id);
  if (!found) return null;
  const { passwordHash: _, ...profile } = found;
  return profile;
}

export async function verifyLocalCredentials(
  email: string,
  password: string
): Promise<UserProfile | null> {
  const user = await findLocalUserByEmail(email);
  if (!user) return null;
  if (user.passwordHash !== hashPassword(password)) return null;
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
  return mutateDb((db) => {
    const exists = db.users.find((u) => u.email.toLowerCase() === input.email.toLowerCase());
    if (exists) {
      throw new Error("Account with this email already exists");
    }
    const newUser: StoredUser = {
      id: crypto.randomUUID(),
      email: input.email.trim().toLowerCase(),
      passwordHash: hashPassword(input.password),
      role: input.role,
      language: input.language,
      full_name: input.full_name,
    };
    db.users.push(newUser);
    const { passwordHash: _, ...profile } = newUser;
    return profile;
  });
}

export class MockDataRepository implements DataRepository {
  async listFarmers(ownerId: string): Promise<Farmer[]> {
    const db = await readDb();
    return db.farmers.filter((f) => f.owner_id === ownerId);
  }

  async createFarmer(
    ownerId: string,
    input: { name: string; village_or_woreda: string; consent_at: string }
  ): Promise<Farmer> {
    return mutateDb((db) => {
      const farmer: Farmer = {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        name: input.name,
        village_or_woreda: input.village_or_woreda,
        consent_at: input.consent_at,
        created_at: new Date().toISOString(),
      };
      db.farmers.push(farmer);
      return farmer;
    });
  }

  async updateFarmer(
    ownerId: string,
    farmerId: string,
    input: { name?: string; village_or_woreda?: string }
  ): Promise<Farmer | null> {
    return mutateDb((db) => {
      const idx = db.farmers.findIndex((f) => f.id === farmerId && f.owner_id === ownerId);
      if (idx === -1) return null;
      const updated: Farmer = {
        ...db.farmers[idx],
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.village_or_woreda !== undefined
          ? { village_or_woreda: input.village_or_woreda }
          : {}),
      };
      db.farmers[idx] = updated;
      // Keep denormalized plot display fields in sync
      for (const p of db.plots) {
        if (p.owner_id === ownerId && p.farmer_id === farmerId) {
          p.farmer_name = updated.name;
          p.village_or_woreda = updated.village_or_woreda;
        }
      }
      return updated;
    });
  }

  async deleteFarmer(ownerId: string, farmerId: string): Promise<boolean> {
    return mutateDb((db) => {
      const idx = db.farmers.findIndex((f) => f.id === farmerId && f.owner_id === ownerId);
      if (idx === -1) return false;
      db.farmers.splice(idx, 1);
      const removedPlotIds = new Set(
        db.plots.filter((p) => p.owner_id === ownerId && p.farmer_id === farmerId).map((p) => p.id)
      );
      db.plots = db.plots.filter((p) => !(p.owner_id === ownerId && p.farmer_id === farmerId));
      db.plot_media = db.plot_media.filter((m) => !removedPlotIds.has(m.plot_id));
      db.soil_snapshots = db.soil_snapshots.filter((s) => !removedPlotIds.has(s.plot_id));
      db.season_plans = db.season_plans.filter((s) => !removedPlotIds.has(s.plot_id));
      db.messages = db.messages.filter((m) => !removedPlotIds.has(m.plot_id));
      db.harvest_records = db.harvest_records.filter((h) => !removedPlotIds.has(h.plot_id));
      if (db.plot_events) {
        db.plot_events = db.plot_events.filter((e) => !removedPlotIds.has(e.plot_id));
      }
      if (db.advice_feedback) {
        db.advice_feedback = db.advice_feedback.filter((f) => !removedPlotIds.has(f.plot_id));
      }
      if (db.season_activities) {
        db.season_activities = db.season_activities.filter((a) => !removedPlotIds.has(a.plot_id));
      }
      if (db.plot_indicators) {
        db.plot_indicators = db.plot_indicators.filter((i) => !removedPlotIds.has(i.plot_id));
      }
      if (db.channel_links) {
        db.channel_links = db.channel_links.filter((c) => !removedPlotIds.has(c.plot_id));
      }
      if (db.channel_sessions) {
        db.channel_sessions = db.channel_sessions.filter((s) => !removedPlotIds.has(s.plot_id));
      }
      if (db.channel_logs) {
        db.channel_logs = db.channel_logs.filter((l) => !removedPlotIds.has(l.plot_id));
      }
      return true;
    });
  }

  async listPlots(ownerId: string): Promise<Plot[]> {
    const db = await readDb();
    const farmersMap = new Map(
      db.farmers.filter((f) => f.owner_id === ownerId).map((f) => [f.id, f])
    );
    return db.plots
      .filter((p) => p.owner_id === ownerId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((p) => {
        const farmer = farmersMap.get(p.farmer_id);
        return {
          ...p,
          farmer_name: farmer?.name || p.farmer_name,
          village_or_woreda: farmer?.village_or_woreda || p.village_or_woreda,
        };
      });
  }

  async getPlot(ownerId: string, plotId: string): Promise<Plot | null> {
    const db = await readDb();
    const plot = db.plots.find((p) => p.id === plotId && p.owner_id === ownerId);
    if (!plot) return null;
    const farmer = db.farmers.find((f) => f.id === plot.farmer_id && f.owner_id === ownerId);
    return {
      ...plot,
      farmer_name: farmer?.name || plot.farmer_name,
      village_or_woreda: farmer?.village_or_woreda || plot.village_or_woreda,
    };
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
    }
  ): Promise<Plot> {
    return mutateDb((db) => {
      const farmer = db.farmers.find(
        (f) => f.id === input.farmer_id && f.owner_id === ownerId
      );
      if (!farmer) {
        throw new Error("Farmer not found or access denied");
      }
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
        created_at: new Date().toISOString(),
      };
      db.plots.push(plot);
      return plot;
    });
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
    }
  ): Promise<Plot | null> {
    return mutateDb((db) => {
      const idx = db.plots.findIndex((p) => p.id === plotId && p.owner_id === ownerId);
      if (idx === -1) return null;
      const current = db.plots[idx];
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
      };
      db.plots[idx] = updated;
      return updated;
    });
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
    return mutateDb((db) => {
      const plot = db.plots.find((p) => p.id === input.plot_id && p.owner_id === ownerId);
      if (!plot) throw new Error("Plot not found");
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
      db.plot_media.push(media);
      return media;
    });
  }

  async listPlotMedia(ownerId: string, plotId: string): Promise<PlotMedia[]> {
    const db = await readDb();
    return db.plot_media.filter((m) => m.owner_id === ownerId && m.plot_id === plotId);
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
        // ignore missing meta
      }
      return { buffer, mimeType };
    } catch {
      return null;
    }
  }

  async getLatestSnapshot(ownerId: string, plotId: string): Promise<SoilSnapshot | null> {
    const db = await readDb();
    const matches = db.soil_snapshots
      .filter((s) => s.owner_id === ownerId && s.plot_id === plotId)
      .sort((a, b) => b.fetched_at.localeCompare(a.fetched_at));
    return matches[0] || null;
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
    return mutateDb((db) => {
      const plot = db.plots.find((p) => p.id === input.plot_id && p.owner_id === ownerId);
      if (!plot) throw new Error("Plot not found");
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
      db.soil_snapshots.push(snap);
      return snap;
    });
  }

  async updateSnapshotPhotoCues(
    ownerId: string,
    plotId: string,
    cues: PhotoCues
  ): Promise<SoilSnapshot | null> {
    return mutateDb((db) => {
      const matches = db.soil_snapshots
        .filter((s) => s.owner_id === ownerId && s.plot_id === plotId)
        .sort((a, b) => b.fetched_at.localeCompare(a.fetched_at));
      if (matches.length === 0) return null;
      matches[0].photo_cues = cues;
      return matches[0];
    });
  }

  async getLatestPlan(ownerId: string, plotId: string): Promise<SeasonPlan | null> {
    const db = await readDb();
    const matches = db.season_plans
      .filter((p) => p.owner_id === ownerId && p.plot_id === plotId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    return matches[0] || null;
  }

  async savePlan(
    ownerId: string,
    input: Omit<SeasonPlan, "id" | "owner_id" | "created_at">
  ): Promise<SeasonPlan> {
    return mutateDb((db) => {
      const plot = db.plots.find((p) => p.id === input.plot_id && p.owner_id === ownerId);
      if (!plot) throw new Error("Plot not found");
      const plan: SeasonPlan = {
        ...input,
        id: crypto.randomUUID(),
        owner_id: ownerId,
        created_at: new Date().toISOString(),
      };
      db.season_plans.push(plan);
      return plan;
    });
  }

  async listMessages(ownerId: string, plotId: string): Promise<PlotMessage[]> {
    const db = await readDb();
    return db.messages
      .filter((m) => m.owner_id === ownerId && m.plot_id === plotId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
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
    return mutateDb((db) => {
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
      db.messages.push(msg);
      return msg;
    });
  }

  async listHarvests(ownerId: string, plotId: string): Promise<HarvestRecord[]> {
    const db = await readDb();
    return db.harvest_records
      .filter((h) => h.owner_id === ownerId && h.plot_id === plotId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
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
    return mutateDb((db) => {
      const plot = db.plots.find((p) => p.id === input.plot_id && p.owner_id === ownerId);
      if (!plot) throw new Error("Plot not found");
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
      db.harvest_records.push(record);
      return record;
    });
  }

  async listPlotEvents(ownerId: string, plotId: string): Promise<PlotEvent[]> {
    const db = await readDb();
    return (db.plot_events || [])
      .filter((e) => e.owner_id === ownerId && e.plot_id === plotId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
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
    return mutateDb((db) => {
      const plot = db.plots.find((p) => p.id === input.plot_id && p.owner_id === ownerId);
      if (!plot) throw new Error("Plot not found");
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
      if (!db.plot_events) db.plot_events = [];
      db.plot_events.push(event);
      return event;
    });
  }

  async listFeedback(ownerId: string, plotId: string): Promise<AdviceFeedback[]> {
    const db = await readDb();
    return (db.advice_feedback || [])
      .filter((f) => f.owner_id === ownerId && f.plot_id === plotId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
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
    return mutateDb((db) => {
      const plot = db.plots.find((p) => p.id === input.plot_id && p.owner_id === ownerId);
      if (!plot) throw new Error("Plot not found");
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
      if (!db.advice_feedback) db.advice_feedback = [];
      db.advice_feedback.push(entry);
      return entry;
    });
  }

  async listActivities(ownerId: string, plotId: string): Promise<SeasonActivity[]> {
    const db = await readDb();
    return (db.season_activities || [])
      .filter((a) => a.owner_id === ownerId && a.plot_id === plotId)
      .sort((a, b) => b.activity_date.localeCompare(a.activity_date));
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
    return mutateDb((db) => {
      const plot = db.plots.find((p) => p.id === input.plot_id && p.owner_id === ownerId);
      if (!plot) throw new Error("Plot not found");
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
      if (!db.season_activities) db.season_activities = [];
      db.season_activities.push(entry);
      return entry;
    });
  }

  async listIndicators(ownerId: string, plotId: string): Promise<PlotIndicator[]> {
    const db = await readDb();
    return (db.plot_indicators || [])
      .filter((i) => i.owner_id === ownerId && i.plot_id === plotId)
      .sort((a, b) => b.observed_date.localeCompare(a.observed_date));
  }

  async upsertIndicator(
    ownerId: string,
    input: Omit<PlotIndicator, "id" | "owner_id" | "created_at">
  ): Promise<PlotIndicator> {
    return mutateDb((db) => {
      const plot = db.plots.find((p) => p.id === input.plot_id && p.owner_id === ownerId);
      if (!plot) throw new Error("Plot not found");
      if (!db.plot_indicators) db.plot_indicators = [];
      const existingIdx = db.plot_indicators.findIndex(
        (i) =>
          i.owner_id === ownerId &&
          i.plot_id === input.plot_id &&
          i.observed_date === input.observed_date
      );
      const record: PlotIndicator = {
        ...input,
        id: existingIdx >= 0 ? db.plot_indicators[existingIdx].id : crypto.randomUUID(),
        owner_id: ownerId,
        created_at:
          existingIdx >= 0
            ? db.plot_indicators[existingIdx].created_at
            : new Date().toISOString(),
      };
      if (existingIdx >= 0) {
        db.plot_indicators[existingIdx] = record;
      } else {
        db.plot_indicators.push(record);
      }
      return record;
    });
  }

  async listChannelLinks(ownerId: string, plotId?: string): Promise<ChannelLink[]> {
    const db = await readDb();
    return (db.channel_links || [])
      .filter((c) => c.owner_id === ownerId && (!plotId || c.plot_id === plotId))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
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
    return mutateDb((db) => {
      const plot = db.plots.find((p) => p.id === input.plot_id && p.owner_id === ownerId);
      if (!plot) throw new Error("Plot not found");
      if (!db.channel_links) db.channel_links = [];
      const existingIdx = db.channel_links.findIndex(
        (c) =>
          c.owner_id === ownerId &&
          c.plot_id === input.plot_id &&
          c.channel === input.channel &&
          c.phone_e164 === input.phone_e164
      );
      const now = new Date().toISOString();
      const record: ChannelLink = {
        id: existingIdx >= 0 ? db.channel_links[existingIdx].id : crypto.randomUUID(),
        owner_id: ownerId,
        farmer_id: input.farmer_id,
        plot_id: input.plot_id,
        channel: input.channel,
        phone_e164: input.phone_e164,
        external_user_id:
          input.external_user_id ??
          (existingIdx >= 0 ? db.channel_links[existingIdx].external_user_id : null),
        language: input.language,
        status: input.status,
        opted_in_at:
          input.status === "opted_in"
            ? now
            : existingIdx >= 0
              ? db.channel_links[existingIdx].opted_in_at
              : null,
        opted_out_at: input.status === "opted_out" ? now : null,
        created_at:
          existingIdx >= 0 ? db.channel_links[existingIdx].created_at : now,
      };
      if (existingIdx >= 0) db.channel_links[existingIdx] = record;
      else db.channel_links.push(record);
      return record;
    });
  }

  async updateChannelLinkStatus(
    ownerId: string,
    linkId: string,
    status: ChannelLinkStatus,
    externalUserId?: string | null
  ): Promise<ChannelLink | null> {
    return mutateDb((db) => {
      if (!db.channel_links) return null;
      const idx = db.channel_links.findIndex((c) => c.id === linkId && c.owner_id === ownerId);
      if (idx === -1) return null;
      const now = new Date().toISOString();
      const current = db.channel_links[idx];
      const updated: ChannelLink = {
        ...current,
        status,
        ...(externalUserId !== undefined ? { external_user_id: externalUserId } : {}),
        ...(status === "opted_in" ? { opted_in_at: now, opted_out_at: null } : {}),
        ...(status === "opted_out" ? { opted_out_at: now } : {}),
      };
      db.channel_links[idx] = updated;
      return updated;
    });
  }

  async findChannelLinkByEndpoint(
    channel: ChannelKind,
    phoneOrExternalId: string
  ): Promise<ChannelLink | null> {
    const db = await readDb();
    const target = phoneOrExternalId.trim();
    const matches = (db.channel_links || []).filter(
      (c) =>
        c.channel === channel &&
        (c.phone_e164 === target || (c.external_user_id && c.external_user_id === target))
    );
    return matches[0] || null;
  }

  async getChannelSession(
    ownerId: string,
    channelLinkId: string
  ): Promise<ChannelSession | null> {
    const db = await readDb();
    return (
      (db.channel_sessions || []).find(
        (s) => s.owner_id === ownerId && s.channel_link_id === channelLinkId
      ) || null
    );
  }

  async saveChannelSession(
    ownerId: string,
    input: Omit<ChannelSession, "id" | "owner_id" | "updated_at">
  ): Promise<ChannelSession> {
    return mutateDb((db) => {
      if (!db.channel_sessions) db.channel_sessions = [];
      const idx = db.channel_sessions.findIndex(
        (s) => s.owner_id === ownerId && s.channel_link_id === input.channel_link_id
      );
      const record: ChannelSession = {
        ...input,
        id: idx >= 0 ? db.channel_sessions[idx].id : crypto.randomUUID(),
        owner_id: ownerId,
        updated_at: new Date().toISOString(),
      };
      if (idx >= 0) db.channel_sessions[idx] = record;
      else db.channel_sessions.push(record);
      return record;
    });
  }

  async addChannelLog(
    ownerId: string,
    input: Omit<ChannelLog, "id" | "owner_id" | "created_at">
  ): Promise<ChannelLog> {
    return mutateDb((db) => {
      if (!db.channel_logs) db.channel_logs = [];
      const record: ChannelLog = {
        ...input,
        id: crypto.randomUUID(),
        owner_id: ownerId,
        created_at: new Date().toISOString(),
      };
      db.channel_logs.push(record);
      return record;
    });
  }

  async listChannelLogs(ownerId: string, limit = 50): Promise<ChannelLog[]> {
    const db = await readDb();
    return (db.channel_logs || [])
      .filter((l) => l.owner_id === ownerId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  }

  async updateProfileLanguage(userId: string, language: Language): Promise<void> {
    await mutateDb((db) => {
      const u = db.users.find((x) => x.id === userId);
      if (u) u.language = language;
    });
  }
}

