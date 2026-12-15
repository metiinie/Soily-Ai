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
} from "../types";

export interface DataRepository {
  listFarmers(ownerId: string): Promise<Farmer[]>;
  createFarmer(
    ownerId: string,
    input: { name: string; village_or_woreda: string; consent_at: string }
  ): Promise<Farmer>;

  listPlots(ownerId: string): Promise<Plot[]>;
  getPlot(ownerId: string, plotId: string): Promise<Plot | null>;
  createPlot(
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
  ): Promise<Plot>;

  addPlotMedia(
    ownerId: string,
    input: {
      plot_id: string;
      kind: "soil_photo" | "voice_answer";
      question_key?: string;
      storage_path: string;
      transcript?: string;
    }
  ): Promise<PlotMedia>;
  listPlotMedia(ownerId: string, plotId: string): Promise<PlotMedia[]>;
  savePrivateFile(
    ownerId: string,
    filename: string,
    buffer: Buffer,
    mimeType: string
  ): Promise<string>;
  readPrivateFile(
    ownerId: string,
    storagePath: string
  ): Promise<{ buffer: Buffer; mimeType: string } | null>;

  getLatestSnapshot(ownerId: string, plotId: string): Promise<SoilSnapshot | null>;
  saveSnapshot(
    ownerId: string,
    input: {
      plot_id: string;
      source: string;
      depth: string;
      properties: SoilSnapshot["properties"];
      photo_cues: PhotoCues | null;
    }
  ): Promise<SoilSnapshot>;
  updateSnapshotPhotoCues(
    ownerId: string,
    plotId: string,
    cues: PhotoCues
  ): Promise<SoilSnapshot | null>;

  getLatestPlan(ownerId: string, plotId: string): Promise<SeasonPlan | null>;
  savePlan(
    ownerId: string,
    input: Omit<SeasonPlan, "id" | "owner_id" | "created_at">
  ): Promise<SeasonPlan>;

  listMessages(ownerId: string, plotId: string): Promise<PlotMessage[]>;
  addMessage(
    ownerId: string,
    input: {
      plot_id: string;
      role: "user" | "assistant";
      text: string;
      language: Language;
      audio_path?: string | null;
    }
  ): Promise<PlotMessage>;

  listHarvests(ownerId: string, plotId: string): Promise<HarvestRecord[]>;
  addHarvest(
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
  ): Promise<HarvestRecord>;

  updateProfileLanguage(userId: string, language: Language): Promise<void>;
  updateUserRole?(userId: string, role: Role): Promise<void>;
}

export function getSupabaseEnv(): { url: string; anonKey: string } | null {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey =
    process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (url && anonKey) return { url, anonKey };
  return null;
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseEnv() !== null;
}

