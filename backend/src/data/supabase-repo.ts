import {
  createServerClient,
  parseCookieHeader,
  serializeCookieHeader,
  type CookieOptions,
} from "@supabase/ssr";
import crypto from "crypto";
import type {
  Farmer,
  HarvestRecord,
  Language,
  PhotoCues,
  Plot,
  PlotGeometry,
  PlotMedia,
  PlotMessage,
  Season,
  SeasonPlan,
  SoilSnapshot,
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
      setAll(cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>) {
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
    input: { name: string; village_or_woreda: string; consent_at: string }
  ): Promise<Farmer> {
    const supabase = this.client();
    const { data, error } = await supabase
      .from("farmers")
      .insert({
        owner_id: ownerId,
        name: input.name,
        village_or_woreda: input.village_or_woreda,
        consent_at: input.consent_at,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as Farmer;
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

  async updateProfileLanguage(userId: string, language: Language): Promise<void> {
    const supabase = this.client();
    await supabase.from("profiles").update({ language }).eq("id", userId);
  }
}

