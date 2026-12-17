import {
  createServerClient,
  parseCookieHeader,
  serializeCookieHeader,
  type CookieOptions,
} from "@supabase/ssr";
import crypto from "crypto";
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
  Season,
  SeasonActivity,
  SeasonPlan,
  SoilCalibration,
  SoilSnapshot,
  WatchAlertType,
} from "../types";
import { getSupabaseEnv, type DataRepository } from "./repository";

export function createSupabaseClientForRequest(
  cookieHeader: string,
  setCookiesOut: string[]
) {
  const env = getSupabaseEnv();
  if (!env) throw new Error("Supabase environment variables are not configured");

  return createServerClient(env.url, env.anonKey, {
    cookies: {
      getAll() {
        return parseCookieHeader(cookieHeader).map(({ name, value }) => ({
          name,
          value: value ?? "",
        }));
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
        for (const { name, value, options } of cookiesToSet) {
          setCookiesOut.push(serializeCookieHeader(name, value, options));
        }
      },
    },
  });
}

function geometryToEwkt(geometry: PlotGeometry): string {
  if (geometry.type === "Point") {
    return `SRID=4326;POINT(${geometry.coordinates[0]} ${geometry.coordinates[1]})`;
  }
  const ring = geometry.coordinates[0].map(([lon, lat]) => `${lon} ${lat}`).join(", ");
  return `SRID=4326;POLYGON((${ring}))`;
}

export class SupabaseDataRepository implements DataRepository {
  constructor(
    private readonly cookieHeader: string,
    private readonly setCookiesOut: string[]
  ) {}

  private client() {
    return createSupabaseClientForRequest(this.cookieHeader, this.setCookiesOut);
  }

  async listFarmers(ownerId: string): Promise<Farmer[]> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("farmers")
      .select("*")
      .eq("owner_id", ownerId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []) as Farmer[];
  }

  async createFarmer(
    ownerId: string,
    input: {
      name: string;
      village_or_woreda: string;
      consent_at: string;
      org_id?: string | null;
      org_consent_at?: string | null;
    }
  ): Promise<Farmer> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("farmers")
      .insert({
        owner_id: ownerId,
        name: input.name,
        village_or_woreda: input.village_or_woreda,
        consent_at: input.consent_at,
        org_id: input.org_id ?? null,
        org_consent_at: input.org_consent_at ?? null,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as Farmer;
  }

  async updateFarmer(
    ownerId: string,
    farmerId: string,
    input: { name?: string; village_or_woreda?: string }
  ): Promise<Farmer | null> {
    const supabase = this.client();
    const patch: Record<string, unknown> = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.village_or_woreda !== undefined) {
      patch.village_or_woreda = input.village_or_woreda;
    }
    const { data, error } = await supabase
      .from("farmers")
      .update(patch)
      .eq("owner_id", ownerId)
      .eq("id", farmerId)
      .select()
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as Farmer) || null;
  }

  async deleteFarmer(ownerId: string, farmerId: string): Promise<boolean> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("farmers")
      .delete()
      .eq("owner_id", ownerId)
      .eq("id", farmerId)
      .select("id");
    if (error) throw new Error(error.message);
    return Array.isArray(data) && data.length > 0;
  }

  async listPlots(ownerId: string): Promise<Plot[]> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("plots")
      .select("*, farmers(name, village_or_woreda)")
      .eq("owner_id", ownerId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []).map((row: Record<string, unknown>) => {
      const f = row.farmers as { name?: string; village_or_woreda?: string } | null;
      return {
        id: String(row.id),
        owner_id: String(row.owner_id),
        farmer_id: String(row.farmer_id),
        farmer_name: f?.name,
        village_or_woreda: f?.village_or_woreda,
        name: String(row.name),
        geometry: row.geometry_geojson as PlotGeometry,
        area_ha: Number(row.area_ha),
        last_crop: String(row.last_crop || ""),
        inputs_used: String(row.inputs_used || ""),
        problems: String(row.problems || ""),
        needs_visit: Boolean(row.needs_visit),
        needs_visit_note: (row.needs_visit_note as string | null) ?? null,
        needs_visit_at: (row.needs_visit_at as string | null) ?? null,
        muted_alert_types: Array.isArray(row.muted_alert_types)
          ? (row.muted_alert_types as WatchAlertType[])
          : [],
        created_at: String(row.created_at),
      };
    });
  }

  async getPlot(ownerId: string, plotId: string): Promise<Plot | null> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("plots")
      .select("*, farmers(name, village_or_woreda)")
      .eq("owner_id", ownerId)
      .eq("id", plotId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const f = data.farmers as { name?: string; village_or_woreda?: string } | null;
    return {
      id: String(data.id),
      owner_id: String(data.owner_id),
      farmer_id: String(data.farmer_id),
      farmer_name: f?.name,
      village_or_woreda: f?.village_or_woreda,
      name: String(data.name),
      geometry: data.geometry_geojson as PlotGeometry,
      area_ha: Number(data.area_ha),
      last_crop: String(data.last_crop || ""),
      inputs_used: String(data.inputs_used || ""),
      problems: String(data.problems || ""),
      needs_visit: Boolean(data.needs_visit),
      needs_visit_note: (data.needs_visit_note as string | null) ?? null,
      needs_visit_at: (data.needs_visit_at as string | null) ?? null,
      muted_alert_types: Array.isArray(data.muted_alert_types)
        ? (data.muted_alert_types as WatchAlertType[])
        : [],
      created_at: String(data.created_at),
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
      org_id?: string | null;
    }
  ): Promise<Plot> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("plots")
      .insert({
        owner_id: ownerId,
        farmer_id: input.farmer_id,
        name: input.name,
        geometry: geometryToEwkt(input.geometry),
        geometry_geojson: input.geometry,
        area_ha: input.area_ha,
        last_crop: input.last_crop,
        inputs_used: input.inputs_used,
        problems: input.problems,
        org_id: input.org_id ?? null,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return {
      ...(data as Record<string, unknown>),
      geometry: data.geometry_geojson as PlotGeometry,
      area_ha: Number(data.area_ha),
    } as Plot;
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
    const supabase = this.client();
    const patch: Record<string, unknown> = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.geometry !== undefined) {
      patch.geometry = geometryToEwkt(input.geometry);
      patch.geometry_geojson = input.geometry;
    }
    if (input.area_ha !== undefined) patch.area_ha = input.area_ha;
    if (input.last_crop !== undefined) patch.last_crop = input.last_crop;
    if (input.inputs_used !== undefined) patch.inputs_used = input.inputs_used;
    if (input.problems !== undefined) patch.problems = input.problems;
    if (input.needs_visit !== undefined) patch.needs_visit = input.needs_visit;
    if (input.needs_visit_note !== undefined) patch.needs_visit_note = input.needs_visit_note;
    if (input.needs_visit_at !== undefined) patch.needs_visit_at = input.needs_visit_at;
    if (input.muted_alert_types !== undefined) {
      patch.muted_alert_types = input.muted_alert_types;
    }
    if (input.org_id !== undefined) patch.org_id = input.org_id;

    const { data, error } = await supabase
      .from("plots")
      .update(patch)
      .eq("owner_id", ownerId)
      .eq("id", plotId)
      .select()
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    return {
      ...(data as Record<string, unknown>),
      geometry: data.geometry_geojson as PlotGeometry,
      area_ha: Number(data.area_ha),
    } as Plot;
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
    const supabase = this.client();
    const { data, error } = await supabase
      .from("plot_media")
      .insert({ owner_id: ownerId, ...input })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as PlotMedia;
  }

  async listPlotMedia(ownerId: string, plotId: string): Promise<PlotMedia[]> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("plot_media")
      .select("*")
      .eq("owner_id", ownerId)
      .eq("plot_id", plotId);
    if (error) throw new Error(error.message);
    return (data || []) as PlotMedia[];
  }

  async savePrivateFile(
    ownerId: string,
    filename: string,
    buffer: Buffer,
    mimeType: string
  ): Promise<string> {
    const supabase = this.client();
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `${ownerId}/${Date.now()}-${crypto.randomBytes(4).toString("hex")}-${safeName}`;
    const { error } = await supabase.storage
      .from("plot-media")
      .upload(storagePath, buffer, { contentType: mimeType, upsert: false });
    if (error) throw new Error(error.message);
    return storagePath;
  }

  async readPrivateFile(
    ownerId: string,
    storagePath: string
  ): Promise<{ buffer: Buffer; mimeType: string } | null> {
    if (!storagePath.startsWith(`${ownerId}/`)) return null;
    const supabase = this.client();
    const { data, error } = await supabase.storage.from("plot-media").download(storagePath);
    if (error || !data) return null;
    const arr = await data.arrayBuffer();
    return { buffer: Buffer.from(arr), mimeType: data.type || "application/octet-stream" };
  }

  async getLatestSnapshot(ownerId: string, plotId: string): Promise<SoilSnapshot | null> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("soil_snapshots")
      .select("*")
      .eq("owner_id", ownerId)
      .eq("plot_id", plotId)
      .order("fetched_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as SoilSnapshot) || null;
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
    const supabase = this.client();
    const { data, error } = await supabase
      .from("soil_snapshots")
      .insert({ owner_id: ownerId, ...input })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as SoilSnapshot;
  }

  async updateSnapshotPhotoCues(
    ownerId: string,
    plotId: string,
    cues: PhotoCues
  ): Promise<SoilSnapshot | null> {
    const latest = await this.getLatestSnapshot(ownerId, plotId);
    if (!latest) return null;
    const supabase = this.client();
    const { data, error } = await supabase
      .from("soil_snapshots")
      .update({ photo_cues: cues })
      .eq("id", latest.id)
      .eq("owner_id", ownerId)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as SoilSnapshot;
  }

  async getLatestPlan(ownerId: string, plotId: string): Promise<SeasonPlan | null> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("season_plans")
      .select("*")
      .eq("owner_id", ownerId)
      .eq("plot_id", plotId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as SeasonPlan) || null;
  }

  async listPlans(ownerId: string, plotId: string): Promise<SeasonPlan[]> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("season_plans")
      .select("*")
      .eq("owner_id", ownerId)
      .eq("plot_id", plotId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []) as SeasonPlan[];
  }

  async savePlan(
    ownerId: string,
    input: Omit<SeasonPlan, "id" | "owner_id" | "created_at">
  ): Promise<SeasonPlan> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("season_plans")
      .insert({ owner_id: ownerId, ...input })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as SeasonPlan;
  }

  async listMessages(ownerId: string, plotId: string): Promise<PlotMessage[]> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("messages")
      .select("*")
      .eq("owner_id", ownerId)
      .eq("plot_id", plotId)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return (data || []) as PlotMessage[];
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
    const supabase = this.client();
    const { data, error } = await supabase
      .from("messages")
      .insert({ owner_id: ownerId, ...input })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as PlotMessage;
  }

  async listHarvests(ownerId: string, plotId: string): Promise<HarvestRecord[]> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("harvest_records")
      .select("*")
      .eq("owner_id", ownerId)
      .eq("plot_id", plotId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []) as HarvestRecord[];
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
    const supabase = this.client();
    const { data, error } = await supabase
      .from("harvest_records")
      .insert({ owner_id: ownerId, ...input })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as HarvestRecord;
  }

  async listPlotEvents(ownerId: string, plotId: string): Promise<PlotEvent[]> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("plot_events")
      .select("*")
      .eq("owner_id", ownerId)
      .eq("plot_id", plotId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []) as PlotEvent[];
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
    const supabase = this.client();
    const { data, error } = await supabase
      .from("plot_events")
      .insert({
        owner_id: ownerId,
        plot_id: input.plot_id,
        event_type: input.event_type,
        title: input.title,
        message: input.message,
        source: input.source || "system",
        payload: input.payload || {},
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as PlotEvent;
  }

  async listFeedback(ownerId: string, plotId: string): Promise<AdviceFeedback[]> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("advice_feedback")
      .select("*")
      .eq("owner_id", ownerId)
      .eq("plot_id", plotId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []) as AdviceFeedback[];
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
    const supabase = this.client();
    const { data, error } = await supabase
      .from("advice_feedback")
      .insert({
        owner_id: ownerId,
        plot_id: input.plot_id,
        screen: input.screen,
        helpful: input.helpful,
        problem_report: input.problem_report,
        language: input.language,
        plan_id: input.plan_id ?? null,
        message_id: input.message_id ?? null,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as AdviceFeedback;
  }

  async listActivities(ownerId: string, plotId: string): Promise<SeasonActivity[]> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("season_activities")
      .select("*")
      .eq("owner_id", ownerId)
      .eq("plot_id", plotId)
      .order("activity_date", { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []) as SeasonActivity[];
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
    const supabase = this.client();
    const { data, error } = await supabase
      .from("season_activities")
      .insert({ owner_id: ownerId, ...input })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as SeasonActivity;
  }

  async listIndicators(ownerId: string, plotId: string): Promise<PlotIndicator[]> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("plot_indicators")
      .select("*")
      .eq("owner_id", ownerId)
      .eq("plot_id", plotId)
      .order("observed_date", { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []) as PlotIndicator[];
  }

  async upsertIndicator(
    ownerId: string,
    input: Omit<PlotIndicator, "id" | "owner_id" | "created_at">
  ): Promise<PlotIndicator> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("plot_indicators")
      .upsert({ owner_id: ownerId, ...input }, { onConflict: "plot_id,observed_date" })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as PlotIndicator;
  }

  async listChannelLinks(ownerId: string, plotId?: string): Promise<ChannelLink[]> {
    const supabase = this.client();
    let q = supabase.from("channel_links").select("*").eq("owner_id", ownerId);
    if (plotId) q = q.eq("plot_id", plotId);
    const { data, error } = await q.order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []) as ChannelLink[];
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
    const supabase = this.client();
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from("channel_links")
      .insert({
        owner_id: ownerId,
        ...input,
        opted_in_at: input.status === "opted_in" ? now : null,
        opted_out_at: input.status === "opted_out" ? now : null,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as ChannelLink;
  }

  async updateChannelLinkStatus(
    ownerId: string,
    linkId: string,
    status: ChannelLinkStatus,
    externalUserId?: string | null
  ): Promise<ChannelLink | null> {
    const supabase = this.client();
    const now = new Date().toISOString();
    const patch: Record<string, unknown> = { status };
    if (externalUserId !== undefined) patch.external_user_id = externalUserId;
    if (status === "opted_in") {
      patch.opted_in_at = now;
      patch.opted_out_at = null;
    }
    if (status === "opted_out") patch.opted_out_at = now;

    const { data, error } = await supabase
      .from("channel_links")
      .update(patch)
      .eq("owner_id", ownerId)
      .eq("id", linkId)
      .select()
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as ChannelLink) || null;
  }

  async findChannelLinkByEndpoint(
    channel: ChannelKind,
    phoneOrExternalId: string
  ): Promise<ChannelLink | null> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("channel_links")
      .select("*")
      .eq("channel", channel)
      .or(`phone_e164.eq.${phoneOrExternalId},external_user_id.eq.${phoneOrExternalId}`)
      .limit(1)
      .maybeSingle();
    if (error) return null;
    return (data as ChannelLink) || null;
  }

  async getChannelSession(
    ownerId: string,
    channelLinkId: string
  ): Promise<ChannelSession | null> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("channel_sessions")
      .select("*")
      .eq("owner_id", ownerId)
      .eq("channel_link_id", channelLinkId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as ChannelSession) || null;
  }

  async saveChannelSession(
    ownerId: string,
    input: Omit<ChannelSession, "id" | "owner_id" | "updated_at">
  ): Promise<ChannelSession> {
    const supabase = this.client();
    const existing = await this.getChannelSession(ownerId, input.channel_link_id);
    if (existing) {
      const { data, error } = await supabase
        .from("channel_sessions")
        .update({ ...input, updated_at: new Date().toISOString() })
        .eq("id", existing.id)
        .eq("owner_id", ownerId)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as ChannelSession;
    }
    const { data, error } = await supabase
      .from("channel_sessions")
      .insert({ owner_id: ownerId, ...input })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as ChannelSession;
  }

  async addChannelLog(
    ownerId: string,
    input: Omit<ChannelLog, "id" | "owner_id" | "created_at">
  ): Promise<ChannelLog> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("channel_logs")
      .insert({ owner_id: ownerId, ...input })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as ChannelLog;
  }

  async listChannelLogs(ownerId: string, limit = 50): Promise<ChannelLog[]> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("channel_logs")
      .select("*")
      .eq("owner_id", ownerId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw new Error(error.message);
    return (data || []) as ChannelLog[];
  }

  async listOrganizations(
    userId: string
  ): Promise<Array<Organization & { my_role: OrgMemberRole }>> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("organization_members")
      .select("role, organizations(*)")
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return (data || [])
      .filter((row: Record<string, unknown>) => Boolean(row.organizations))
      .map((row: Record<string, unknown>) => ({
        ...(row.organizations as Organization),
        my_role: row.role as OrgMemberRole,
      }));
  }

  async createOrganization(
    userId: string,
    input: { name: string; org_type: OrgType; region_or_woreda: string }
  ): Promise<Organization> {
    const supabase = this.client();
    const { data: org, error } = await supabase
      .from("organizations")
      .insert({ ...input, created_by: userId })
      .select()
      .single();
    if (error) throw new Error(error.message);
    await supabase
      .from("organization_members")
      .insert({ org_id: org.id, user_id: userId, role: "admin" });
    return org as Organization;
  }

  async getOrgMembership(userId: string, orgId: string): Promise<OrganizationMember | null> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("organization_members")
      .select("*")
      .eq("org_id", orgId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as OrganizationMember) || null;
  }

  async listOrgMembers(userId: string, orgId: string): Promise<OrganizationMember[]> {
    const caller = await this.getOrgMembership(userId, orgId);
    if (!caller) return [];
    const supabase = this.client();
    const { data, error } = await supabase
      .from("organization_members")
      .select("*")
      .eq("org_id", orgId);
    if (error) throw new Error(error.message);
    const list = (data || []) as OrganizationMember[];
    return caller.role === "member" ? list.filter((m) => m.user_id === userId) : list;
  }

  async addOrgMemberByEmail(
    adminUserId: string,
    orgId: string,
    email: string,
    role: OrgMemberRole
  ): Promise<OrganizationMember> {
    const caller = await this.getOrgMembership(adminUserId, orgId);
    if (!caller || caller.role !== "admin") {
      throw new Error("Only organization admins can manage members");
    }
    const supabase = this.client();
    const { data: profile, error: pErr } = await supabase
      .from("profiles")
      .select("id, full_name")
      .ilike("full_name", email)
      .maybeSingle();
    if (pErr || !profile) {
      throw new Error("User lookup requires matching profile in Supabase");
    }
    const { data, error } = await supabase
      .from("organization_members")
      .upsert({ org_id: orgId, user_id: profile.id, role }, { onConflict: "org_id,user_id" })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as OrganizationMember;
  }

  async getOrgScopedData(userId: string, orgId: string) {
    const supabase = this.client();
    const membership = await this.getOrgMembership(userId, orgId);
    if (!membership) return null;
    const { data: org } = await supabase
      .from("organizations")
      .select("*")
      .eq("id", orgId)
      .maybeSingle();
    if (!org) return null;

    const { data: plotsRaw } = await supabase
      .from("plots")
      .select("*, farmers(id, name, village_or_woreda, org_consent_at, owner_id, consent_at, org_id, created_at)")
      .eq("org_id", orgId);

    const plots: Plot[] = [];
    const farmerMap = new Map<string, Farmer>();
    for (const row of (plotsRaw || []) as Record<string, unknown>[]) {
      const f = row.farmers as Farmer | null;
      if (membership.role === "member" && String(row.owner_id) !== userId) continue;
      if (membership.role !== "member" && String(row.owner_id) !== userId && !f?.org_consent_at) {
        continue;
      }
      if (f) farmerMap.set(f.id, f);
      plots.push({
        id: String(row.id),
        owner_id: String(row.owner_id),
        farmer_id: String(row.farmer_id),
        farmer_name: f?.name,
        village_or_woreda: f?.village_or_woreda,
        name: String(row.name),
        geometry: row.geometry_geojson as PlotGeometry,
        area_ha: Number(row.area_ha),
        last_crop: String(row.last_crop || ""),
        inputs_used: String(row.inputs_used || ""),
        problems: String(row.problems || ""),
        needs_visit: Boolean(row.needs_visit),
        org_id: (row.org_id as string | null) ?? null,
        created_at: String(row.created_at),
      });
    }

    const plotIds = plots.map((p) => p.id);
    const { data: harvestsRaw } = plotIds.length
      ? await supabase.from("harvest_records").select("*").in("plot_id", plotIds)
      : { data: [] };

    return {
      organization: org as Organization,
      myRole: membership.role,
      plots,
      harvests: (harvestsRaw || []) as HarvestRecord[],
      farmers: Array.from(farmerMap.values()),
    };
  }

  async getFarmerScopedData(userId: string, farmerId: string) {
    const supabase = this.client();
    const { data: farmer } = await supabase
      .from("farmers")
      .select("*")
      .eq("id", farmerId)
      .maybeSingle();
    if (!farmer) return null;
    const f = farmer as Farmer;
    let allowed = f.owner_id === userId;
    if (!allowed && f.org_id && f.org_consent_at) {
      const m = await this.getOrgMembership(userId, f.org_id);
      if (m && (m.role === "admin" || m.role === "agent")) allowed = true;
    }
    if (!allowed) return null;
    const { data: plotsRaw } = await supabase.from("plots").select("*").eq("farmer_id", farmerId);
    const plots = (plotsRaw || []).map((row: Record<string, unknown>) => ({
      ...(row as unknown as Plot),
      geometry: row.geometry_geojson as PlotGeometry,
      area_ha: Number(row.area_ha),
    }));
    const plotIds = plots.map((p) => p.id);
    const { data: harvestsRaw } = plotIds.length
      ? await supabase.from("harvest_records").select("*").in("plot_id", plotIds)
      : { data: [] };
    return { farmer: f, plots, harvests: (harvestsRaw || []) as HarvestRecord[] };
  }

  async listPredictionLogs(ownerId: string, plotId: string): Promise<PredictionLog[]> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("prediction_logs")
      .select("*")
      .eq("owner_id", ownerId)
      .eq("plot_id", plotId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []) as PredictionLog[];
  }

  async addPredictionLog(
    ownerId: string,
    input: Omit<PredictionLog, "id" | "owner_id" | "created_at">
  ): Promise<PredictionLog> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("prediction_logs")
      .insert({ owner_id: ownerId, ...input })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as PredictionLog;
  }

  async linkPredictionToHarvest(
    ownerId: string,
    plotId: string,
    season: Season,
    year: number,
    harvestId: string,
    actualYieldQ: number
  ): Promise<void> {
    const supabase = this.client();
    await supabase
      .from("prediction_logs")
      .update({ actual_harvest_id: harvestId, actual_yield_q: actualYieldQ })
      .eq("owner_id", ownerId)
      .eq("plot_id", plotId)
      .eq("season", season)
      .eq("year", year)
      .is("actual_harvest_id", null);
  }

  async listSoilCalibrations(ownerId: string, plotId: string): Promise<SoilCalibration[]> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("soil_calibrations")
      .select("*")
      .eq("owner_id", ownerId)
      .eq("plot_id", plotId)
      .order("measured_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []) as SoilCalibration[];
  }

  async addSoilCalibration(
    ownerId: string,
    input: Omit<SoilCalibration, "id" | "owner_id" | "created_at">
  ): Promise<SoilCalibration> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("soil_calibrations")
      .insert({ owner_id: ownerId, ...input })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as SoilCalibration;
  }

  async listLearningDataset(ownerId: string) {
    const plots = await this.listPlots(ownerId);
    const supabase = this.client();
    const [h, s, i, a, c] = await Promise.all([
      supabase.from("harvest_records").select("*").eq("owner_id", ownerId),
      supabase.from("soil_snapshots").select("*").eq("owner_id", ownerId),
      supabase.from("plot_indicators").select("*").eq("owner_id", ownerId),
      supabase.from("season_activities").select("*").eq("owner_id", ownerId),
      supabase.from("soil_calibrations").select("*").eq("owner_id", ownerId),
    ]);
    return {
      plots,
      harvests: (h.data || []) as HarvestRecord[],
      snapshots: (s.data || []) as SoilSnapshot[],
      indicators: (i.data || []) as PlotIndicator[],
      activities: (a.data || []) as SeasonActivity[],
      calibrations: (c.data || []) as SoilCalibration[],
    };
  }

  async updateProfileLanguage(userId: string, language: Language): Promise<void> {
    const supabase = this.client();
    await supabase.from("profiles").update({ language }).eq("id", userId);
  }

  private serviceClient() {
    const env = getSupabaseEnv();
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (env && serviceKey) {
      return createServerClient(env.url, serviceKey, {
        cookies: { getAll: () => [], setAll: () => {} },
      });
    }
    return this.client();
  }

  async listConsentGrants(ownerId: string, farmerId?: string): Promise<ConsentGrant[]> {
    const supabase = this.client();
    let q = supabase
      .from("consent_grants")
      .select("*")
      .eq("owner_id", ownerId)
      .order("created_at", { ascending: false });
    if (farmerId) q = q.eq("farmer_id", farmerId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data || []) as ConsentGrant[];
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
      expires_at: string;
    }
  ): Promise<ConsentGrant> {
    const supabase = this.client();
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from("consent_grants")
      .insert({
        owner_id: ownerId,
        farmer_id: input.farmer_id,
        partner_user_id: null,
        partner_email: input.partner_email.trim().toLowerCase(),
        partner_name: input.partner_name,
        partner_kind: input.partner_kind,
        scopes: input.scopes,
        consent_language: input.consent_language,
        consent_text: input.consent_text,
        granted_at: now,
        expires_at: input.expires_at,
        revoked_at: null,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as ConsentGrant;
  }

  async revokeConsentGrant(ownerId: string, grantId: string): Promise<ConsentGrant | null> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("consent_grants")
      .update({ revoked_at: new Date().toISOString() })
      .eq("owner_id", ownerId)
      .eq("id", grantId)
      .select()
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as ConsentGrant) || null;
  }

  async getConsentGrantPublicById(grantId: string) {
    const supabase = this.serviceClient();
    const { data: grant } = await supabase
      .from("consent_grants")
      .select("*")
      .eq("id", grantId)
      .maybeSingle();
    if (!grant) return null;
    const g = grant as ConsentGrant;
    const [{ data: farmer }, { data: plotRows }] = await Promise.all([
      supabase.from("farmers").select("*").eq("id", g.farmer_id).maybeSingle(),
      supabase.from("plots").select("*").eq("farmer_id", g.farmer_id).eq("owner_id", g.owner_id),
    ]);
    if (!farmer) return null;
    const plots = ((plotRows || []) as Array<Record<string, unknown>>).map((row) => ({
      ...(row as unknown as Plot),
      geometry: row.geometry_geojson as PlotGeometry,
      area_ha: Number(row.area_ha),
    }));
    const plotIds = plots.map((p) => p.id);
    if (plotIds.length === 0) {
      return { grant: g, farmer: farmer as Farmer, plots: [], harvests: [], activities: [] };
    }
    const [{ data: hRows }, { data: aRows }] = await Promise.all([
      supabase.from("harvest_records").select("*").in("plot_id", plotIds),
      supabase.from("season_activities").select("*").in("plot_id", plotIds),
    ]);
    return {
      grant: g,
      farmer: farmer as Farmer,
      plots,
      harvests: (hRows || []) as HarvestRecord[],
      activities: (aRows || []) as SeasonActivity[],
    };
  }

  async listConsentAuditLogs(ownerId: string, grantId?: string): Promise<ConsentAuditLog[]> {
    const supabase = this.client();
    let q = supabase
      .from("consent_audit_logs")
      .select("*")
      .eq("owner_id", ownerId)
      .order("created_at", { ascending: false });
    if (grantId) q = q.eq("grant_id", grantId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data || []) as ConsentAuditLog[];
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
    const supabase = this.serviceClient();
    const { data, error } = await supabase
      .from("consent_audit_logs")
      .insert({
        owner_id: input.owner_id,
        grant_id: input.grant_id,
        farmer_id: input.farmer_id,
        actor_id: input.actor_id,
        actor_email: input.actor_email,
        action: input.action,
        scopes_accessed: input.scopes_accessed,
        channel: input.channel,
        note: input.note || "",
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as ConsentAuditLog;
  }

  async listPartnerGrantedData(partnerUserId: string, partnerEmail: string) {
    const supabase = this.serviceClient();
    const nowIso = new Date().toISOString();
    const { data: grants, error } = await supabase
      .from("consent_grants")
      .select("*")
      .or(`partner_user_id.eq.${partnerUserId},partner_email.eq.${partnerEmail.trim().toLowerCase()}`)
      .is("revoked_at", null)
      .gt("expires_at", nowIso);
    if (error) throw new Error(error.message);

    const out: Array<{
      grant: ConsentGrant;
      farmer: Farmer;
      plots: Plot[];
      harvests: HarvestRecord[];
      activities: SeasonActivity[];
    }> = [];
    for (const grant of (grants || []) as ConsentGrant[]) {
      const loaded = await this.getConsentGrantPublicById(grant.id);
      if (loaded) out.push(loaded);
    }
    return out;
  }
}

