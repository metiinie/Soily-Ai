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
  WatchAlertType,
} from "../types";

export interface DataRepository {
  listFarmers(ownerId: string): Promise<Farmer[]>;
  createFarmer(
    ownerId: string,
    input: { name: string; village_or_woreda: string; consent_at: string }
  ): Promise<Farmer>;
  updateFarmer(
    ownerId: string,
    farmerId: string,
    input: { name?: string; village_or_woreda?: string }
  ): Promise<Farmer | null>;
  deleteFarmer(ownerId: string, farmerId: string): Promise<boolean>;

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
  updatePlot(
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
  ): Promise<Plot | null>;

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

  listPlotEvents(ownerId: string, plotId: string): Promise<PlotEvent[]>;
  addPlotEvent(
    ownerId: string,
    input: {
      plot_id: string;
      event_type: string;
      title: string;
      message: string;
      source?: string;
      payload?: Record<string, unknown>;
    }
  ): Promise<PlotEvent>;

  listFeedback(ownerId: string, plotId: string): Promise<AdviceFeedback[]>;
  addFeedback(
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
  ): Promise<AdviceFeedback>;

  listActivities(ownerId: string, plotId: string): Promise<SeasonActivity[]>;
  addActivity(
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
  ): Promise<SeasonActivity>;

  listIndicators(ownerId: string, plotId: string): Promise<PlotIndicator[]>;
  upsertIndicator(
    ownerId: string,
    input: Omit<PlotIndicator, "id" | "owner_id" | "created_at">
  ): Promise<PlotIndicator>;

  listChannelLinks(ownerId: string, plotId?: string): Promise<ChannelLink[]>;
  createOrUpdateChannelLink(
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
  ): Promise<ChannelLink>;
  updateChannelLinkStatus(
    ownerId: string,
    linkId: string,
    status: ChannelLinkStatus,
    externalUserId?: string | null
  ): Promise<ChannelLink | null>;
  findChannelLinkByEndpoint(
    channel: ChannelKind,
    phoneOrExternalId: string
  ): Promise<ChannelLink | null>;

  getChannelSession(ownerId: string, channelLinkId: string): Promise<ChannelSession | null>;
  saveChannelSession(
    ownerId: string,
    input: Omit<ChannelSession, "id" | "owner_id" | "updated_at">
  ): Promise<ChannelSession>;

  addChannelLog(
    ownerId: string,
    input: Omit<ChannelLog, "id" | "owner_id" | "created_at">
  ): Promise<ChannelLog>;
  listChannelLogs(ownerId: string, limit?: number): Promise<ChannelLog[]>;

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

