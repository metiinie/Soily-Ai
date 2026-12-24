import type { PlotGeometry, Season } from "./types";

const STORAGE_KEY = "soily_offline_drafts_v1";
export const MAX_OFFLINE_PHOTO_DATA_URL_CHARS = 550_000;

export interface RegisterPlotDraftPayload {
  client_draft_id?: string;
  farmer_id?: string;
  new_farmer?: {
    name: string;
    village_or_woreda: string;
    consent: true;
    org_id?: string | null;
    org_consent?: boolean;
  };
  name: string;
  geometry: PlotGeometry;
  area_ha: number;
  last_crop: string;
  inputs_used: string;
  problems: string;
  photo_storage_path?: string;
  photo_data_url?: string;
  photo_omitted_size?: boolean;
  voice_answers?: Array<{
    question_key: "last_crop" | "inputs_used" | "problems";
    storage_path?: string;
    transcript?: string;
  }>;
}

export interface HarvestDraftPayload {
  client_draft_id?: string;
  plot_id: string;
  plot_name?: string;
  season: Season;
  year: number;
  crop: string;
  yield_quintal: number;
  total_cost_etb: number;
  price_etb_per_quintal: number;
  estimated_yield_quintal: number | null;
}

export type OfflineDraft =
  | {
      id: string;
      kind: "register_plot";
      payload: RegisterPlotDraftPayload;
      created_at: string;
      status: "pending" | "syncing" | "failed";
      last_error?: string;
      last_attempt_at?: string;
    }
  | {
      id: string;
      kind: "record_harvest";
      payload: HarvestDraftPayload;
      created_at: string;
      status: "pending" | "syncing" | "failed";
      last_error?: string;
      last_attempt_at?: string;
    };

function readAll(): OfflineDraft[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineDraft[]) : [];
  } catch {
    return [];
  }
}

function writeAll(drafts: OfflineDraft[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(drafts));
    window.dispatchEvent(new CustomEvent("soily-drafts-changed"));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function listOfflineDrafts(): OfflineDraft[] {
  return readAll();
}

function makeClientDraftId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `cid-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function enqueueRegistrationDraft(payload: RegisterPlotDraftPayload): OfflineDraft {
  const safePhotoDataUrl =
    payload.photo_data_url && payload.photo_data_url.length <= MAX_OFFLINE_PHOTO_DATA_URL_CHARS
      ? payload.photo_data_url
      : undefined;
  const photoOmitted = Boolean(payload.photo_data_url && !safePhotoDataUrl);

  const draft: OfflineDraft = {
    id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind: "register_plot",
    payload: {
      ...payload,
      photo_data_url: safePhotoDataUrl,
      ...(photoOmitted ? { photo_omitted_size: true } : {}),
      client_draft_id: payload.client_draft_id || makeClientDraftId(),
    },
    created_at: new Date().toISOString(),
    status: "pending",
  };
  writeAll([...readAll(), draft]);
  return draft;
}

export function enqueueHarvestDraft(payload: HarvestDraftPayload): OfflineDraft {
  const draft: OfflineDraft = {
    id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind: "record_harvest",
    payload: {
      ...payload,
      client_draft_id: payload.client_draft_id || makeClientDraftId(),
    },
    created_at: new Date().toISOString(),
    status: "pending",
  };
  writeAll([...readAll(), draft]);
  return draft;
}

export function removeOfflineDraft(id: string): void {
  writeAll(readAll().filter((d) => d.id !== id));
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, b64] = dataUrl.split(",");
  const mimeMatch = header?.match(/data:([^;]+);/);
  const mime = mimeMatch ? mimeMatch[1] : "image/jpeg";
  const bin = atob(b64 || "");
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  if (err instanceof TypeError) return true;
  const msg = err instanceof Error ? err.message.toLowerCase() : "";
  return msg.includes("network") || msg.includes("failed to fetch") || msg.includes("offline");
}

let syncInFlight: Promise<{ synced: number; failed: number; remaining: number }> | null = null;

export async function syncOfflineDrafts(): Promise<{
  synced: number;
  failed: number;
  remaining: number;
}> {
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    const drafts = readAll();
    if (drafts.length === 0) return { synced: 0, failed: 0, remaining: 0 };

    writeAll(drafts.map((d) => ({ ...d, status: "syncing" as const })));

    let synced = 0;
    let failed = 0;
    const remaining: OfflineDraft[] = [];

    for (const draft of drafts) {
      let currentDraft: OfflineDraft = draft;
      try {
        if (currentDraft.kind === "register_plot") {
          let photoPath = currentDraft.payload.photo_storage_path;
          if (!photoPath && currentDraft.payload.photo_data_url) {
            const form = new FormData();
            form.append(
              "file",
              dataUrlToBlob(currentDraft.payload.photo_data_url),
              "soil-photo.jpg"
            );
            const upRes = await fetch("/api/media/upload", { method: "POST", body: form });
            if (!upRes.ok) throw new Error(`Photo upload failed (${upRes.status})`);
            const upJson = (await upRes.json()) as { storage_path: string };
            photoPath = upJson.storage_path;
            // Persist uploaded photo_storage_path immediately so retries do not duplicate uploads
            currentDraft = {
              ...currentDraft,
              payload: {
                ...currentDraft.payload,
                photo_storage_path: photoPath,
                photo_data_url: undefined,
              },
            };
          }

          const {
            photo_data_url: _,
            photo_omitted_size: _omit,
            ...apiPayload
          } = currentDraft.payload;
          const res = await fetch("/api/plots", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...apiPayload,
              client_draft_id: currentDraft.payload.client_draft_id || currentDraft.id,
              ...(photoPath ? { photo_storage_path: photoPath } : {}),
            }),
          });
          if (res.status === 401) {
            throw new Error("Session expired — sign in to sync drafts");
          }
          if (!res.ok) {
            const body = (await res.json().catch(() => ({}))) as { error?: string };
            throw new Error(body.error || `Sync failed (${res.status})`);
          }
          synced += 1;
        } else {
          const { plot_id, plot_name: _, ...bodyPayload } = currentDraft.payload;
          const res = await fetch(`/api/plots/${plot_id}/harvest`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...bodyPayload,
              client_draft_id: currentDraft.payload.client_draft_id || currentDraft.id,
            }),
          });
          if (res.status === 401) {
            throw new Error("Session expired — sign in to sync drafts");
          }
          if (!res.ok) {
            const body = (await res.json().catch(() => ({}))) as { error?: string };
            throw new Error(body.error || `Sync failed (${res.status})`);
          }
          synced += 1;
        }
      } catch (err) {
        failed += 1;
        remaining.push({
          ...currentDraft,
          status: "failed",
          last_error: err instanceof Error ? err.message : "Sync failed",
          last_attempt_at: new Date().toISOString(),
        });
      }
    }

    writeAll(remaining);
    return { synced, failed, remaining: remaining.length };
  })().finally(() => {
    syncInFlight = null;
  });

  return syncInFlight;
}
