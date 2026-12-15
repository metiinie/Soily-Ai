import crypto from "crypto";
import { promises as fs } from "fs";
import path from "path";
import type {
  Farmer,
  HarvestRecord,
  Language,
  PhotoCues,
  Plot,
  PlotGeometry,
  PlotMedia,
  PlotMessage,
  Role,
  Season,
  SeasonPlan,
  SoilSnapshot,
  UserProfile,
} from "@/lib/types";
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
}

const DATA_DIR = path.join(process.cwd(), ".soily-data");
const DB_FILE = path.join(DATA_DIR, "db.json");
const MEDIA_DIR = path.join(DATA_DIR, "private-media");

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
  };
}

async function readDb(): Promise<LocalDbState> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    const raw = await fs.readFile(DB_FILE, "utf-8");
    return JSON.parse(raw) as LocalDbState;
  } catch {
    const initial = createInitialDb();
    await fs.writeFile(DB_FILE, JSON.stringify(initial, null, 2), "utf-8");
    return initial;
  }
}

async function mutateDb<T>(fn: (db: LocalDbState) => T | Promise<T>): Promise<T> {
  let result!: T;
  writeQueue = writeQueue.then(async () => {
    const db = await readDb();
    result = await fn(db);
    await fs.writeFile(DB_FILE, JSON.stringify(db, null, 2), "utf-8");
  });
  await writeQueue;
  return result;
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
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    const relPath = `${ownerId}/${Date.now()}-${crypto.randomBytes(4).toString("hex")}-${safeName}`;
    const fullPath = path.join(MEDIA_DIR, relPath);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, buffer);
    await fs.writeFile(`${fullPath}.meta.json`, JSON.stringify({ mimeType }), "utf-8");
    return relPath;
  }

  async readPrivateFile(
    ownerId: string,
    storagePath: string
  ): Promise<{ buffer: Buffer; mimeType: string } | null> {
    // Enforce RLS-style owner directory prefix check
    if (!storagePath.startsWith(`${ownerId}/`) || storagePath.includes("..")) {
      return null;
    }
    const fullPath = path.join(MEDIA_DIR, storagePath);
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

  async updateProfileLanguage(userId: string, language: Language): Promise<void> {
    await mutateDb((db) => {
      const u = db.users.find((x) => x.id === userId);
      if (u) u.language = language;
    });
  }
}
