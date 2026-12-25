import type { PlotGeometry, Season } from "./types";

const IDB_NAME = "soily_offline_db_v1";
const IDB_STORE = "drafts";
const LEGACY_STORAGE_KEY = "soily_offline_drafts_v1";
const CROSS_TAB_LEASE_KEY = "soily_offline_sync_lease_v1";
const ACTIVE_ID_PREFIX = "soily_active_draft_id:";
const BC_CHANNEL_NAME = "soily_offline_sync_bc";

export const MAX_OFFLINE_PHOTO_BYTES = 1_500_000;
export const MAX_OFFLINE_PHOTO_DATA_URL_CHARS = 2_100_000;
export const OFFLINE_PHOTO_RETENTION_DAYS = 14;
const RETENTION_MS = OFFLINE_PHOTO_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export interface RegisterPlotDraftPayload {
  client_draft_id?: string;
  farmer_id?: string;
  new_farmer?: {
    name: string;
    village_or_woreda: string;
    consent: true;
    consent_version?: string;
    consent_purpose?: string;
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
  local_photo_consent?: boolean;
  photo_omitted_consent?: boolean;
  photo_omitted_size?: boolean;
  photo_expired?: boolean;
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
      expires_at: string;
      status: "pending" | "syncing" | "failed";
      last_error?: string;
      last_attempt_at?: string;
    }
  | {
      id: string;
      kind: "record_harvest";
      payload: HarvestDraftPayload;
      created_at: string;
      expires_at: string;
      status: "pending" | "syncing" | "failed";
      last_error?: string;
      last_attempt_at?: string;
    };

const memoryActiveDraftIds = new Map<string, string>();
let lastStorageErrorMessage: string | null = null;

export function getLastOfflineStorageError(): string | null {
  return lastStorageErrorMessage;
}

export function clearLastOfflineStorageError(): void {
  lastStorageErrorMessage = null;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("soily-storage-error", { detail: { message: null } }));
  }
}

function reportStorageError(message: string): void {
  lastStorageErrorMessage = message;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("soily-storage-error", { detail: { message } }));
  }
}

function makeUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `cid-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Generates or retrieves one stable client_draft_id per active form operation so
 * network timeouts, 502/504 gateway errors, manual retries, and reloads reuse the exact key.
 */
export function getOrCreateActiveDraftId(scopeKey: string): string {
  if (typeof window !== "undefined") {
    try {
      const storageKey = `${ACTIVE_ID_PREFIX}${scopeKey}`;
      const existing = window.sessionStorage.getItem(storageKey);
      if (existing && existing.trim().length >= 4) {
        memoryActiveDraftIds.set(scopeKey, existing);
        return existing;
      }
      const fresh = memoryActiveDraftIds.get(scopeKey) || makeUuid();
      memoryActiveDraftIds.set(scopeKey, fresh);
      window.sessionStorage.setItem(storageKey, fresh);
      return fresh;
    } catch {
      // Fall back to in-memory map if sessionStorage is blocked
    }
  }
  const existingMem = memoryActiveDraftIds.get(scopeKey);
  if (existingMem) return existingMem;
  const fresh = makeUuid();
  memoryActiveDraftIds.set(scopeKey, fresh);
  return fresh;
}

export function clearActiveDraftId(scopeKey: string): void {
  memoryActiveDraftIds.delete(scopeKey);
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.removeItem(`${ACTIVE_ID_PREFIX}${scopeKey}`);
    } catch {
      // Ignore
    }
  }
}

function notifyDraftsChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("soily-drafts-changed"));
  if (typeof BroadcastChannel !== "undefined") {
    try {
      const bc = new BroadcastChannel(BC_CHANNEL_NAME);
      bc.postMessage({ type: "drafts-changed" });
      bc.close();
    } catch {
      // Ignore BroadcastChannel errors
    }
  }
}

export function subscribeCrossTabDraftUpdates(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return () => {};
  }
  let bc: BroadcastChannel | null = null;
  try {
    bc = new BroadcastChannel(BC_CHANNEL_NAME);
    bc.onmessage = () => onChange();
  } catch {
    return () => {};
  }
  return () => {
    try {
      bc?.close();
    } catch {
      // Ignore
    }
  };
}

function openOfflineDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB unavailable in this browser."));
  }
  return new Promise((resolve, reject) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () =>
        reject(req.error || new Error("Could not open local offline draft database."));
      req.onblocked = () =>
        reject(new Error("Offline database upgrade blocked by another open tab."));
    } catch (err) {
      reject(err instanceof Error ? err : new Error("Could not access IndexedDB storage."));
    }
  });
}

async function idbGetAll(): Promise<OfflineDraft[]> {
  const db = await openOfflineDb();
  try {
    return await new Promise<OfflineDraft[]>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const store = tx.objectStore(IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as OfflineDraft[]) || []);
      req.onerror = () => reject(req.error || new Error("Failed to read offline drafts."));
    });
  } finally {
    db.close();
  }
}

async function idbPut(draft: OfflineDraft): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(IDB_STORE, "readwrite");
      const store = tx.objectStore(IDB_STORE);
      const req = store.put(draft);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error || new Error("Failed to write offline draft."));
      tx.onabort = () => reject(tx.error || new Error("Offline storage quota or transaction aborted."));
    });
    lastStorageErrorMessage = null;
  } catch (err) {
    const msg =
      err instanceof Error
        ? `Offline storage failed: ${err.message}`
        : "Offline storage quota exceeded or blocked.";
    reportStorageError(msg);
    throw new Error(msg);
  } finally {
    db?.close();
  }
}

async function idbDelete(id: string): Promise<void> {
  const db = await openOfflineDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      const store = tx.objectStore(IDB_STORE);
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error || new Error("Failed to remove synced draft."));
    });
  } finally {
    db.close();
  }
}

let legacyMigrated = false;
async function migrateLegacyLocalStorageOnce(): Promise<void> {
  if (legacyMigrated || typeof window === "undefined") return;
  legacyMigrated = true;
  try {
    const raw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const item of parsed as OfflineDraft[]) {
        if (item && item.id) {
          await idbPut({
            ...item,
            expires_at:
              item.expires_at || new Date(Date.parse(item.created_at || "") + RETENTION_MS || Date.now() + RETENTION_MS).toISOString(),
          });
        }
      }
    }
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Keep legacy key untouched if migration fails so no data is lost
  }
}

async function enforcePhotoRetention(drafts: OfflineDraft[]): Promise<OfflineDraft[]> {
  const nowMs = Date.now();
  const out: OfflineDraft[] = [];
  for (const d of drafts) {
    const expMs = d.expires_at ? Date.parse(d.expires_at) : Date.parse(d.created_at) + RETENTION_MS;
    if (
      d.kind === "register_plot" &&
      d.payload.photo_data_url &&
      Number.isFinite(expMs) &&
      nowMs > expMs
    ) {
      const updated: OfflineDraft = {
        ...d,
        payload: {
          ...d.payload,
          photo_data_url: undefined,
          photo_expired: true,
        },
      };
      await idbPut(updated).catch(() => {});
      out.push(updated);
    } else {
      out.push(d);
    }
  }
  return out;
}

export async function listOfflineDrafts(): Promise<OfflineDraft[]> {
  if (typeof window === "undefined") return [];
  try {
    await migrateLegacyLocalStorageOnce();
    const all = await idbGetAll();
    const cleaned = await enforcePhotoRetention(all);
    return cleaned
      .map((d): OfflineDraft => {
        if (activeSyncingDraftIds.has(d.id)) {
          return { ...d, status: "syncing" };
        }
        // Recover any legacy or interrupted "syncing" record safely when no sync runs
        if (d.status === "syncing" && !syncInFlight) {
          return { ...d, status: "pending" };
        }
        return d;
      })
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  } catch (err) {
    const msg =
      err instanceof Error ? `Offline read failed: ${err.message}` : "Could not read offline storage.";
    reportStorageError(msg);
    return [];
  }
}

export async function enqueueRegistrationDraft(
  payload: RegisterPlotDraftPayload,
  options?: { initialStatus?: "pending" | "failed"; lastError?: string }
): Promise<OfflineDraft> {
  const clientDraftId = payload.client_draft_id || makeUuid();
  const existing = await listOfflineDrafts();
  const dup = existing.find(
    (d) => d.kind === "register_plot" && d.payload.client_draft_id === clientDraftId
  );

  const consentGranted = Boolean(payload.local_photo_consent);
  const rawPhoto = payload.photo_data_url;
  const withinLimit = Boolean(rawPhoto && rawPhoto.length <= MAX_OFFLINE_PHOTO_DATA_URL_CHARS);
  const safePhotoDataUrl = consentGranted && withinLimit ? rawPhoto : undefined;
  const omittedForConsent = Boolean(rawPhoto && !consentGranted);
  const omittedForSize = Boolean(rawPhoto && consentGranted && !withinLimit);

  const now = new Date();
  const draft: OfflineDraft = {
    id: dup?.id || `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind: "register_plot",
    payload: {
      ...payload,
      client_draft_id: clientDraftId,
      photo_data_url: safePhotoDataUrl,
      ...(omittedForConsent ? { photo_omitted_consent: true } : {}),
      ...(omittedForSize ? { photo_omitted_size: true } : {}),
    },
    created_at: dup?.created_at || now.toISOString(),
    expires_at: dup?.expires_at || new Date(now.getTime() + RETENTION_MS).toISOString(),
    status: options?.initialStatus || "pending",
    ...(options?.lastError ? { last_error: options.lastError, last_attempt_at: now.toISOString() } : {}),
  };

  await idbPut(draft);
  notifyDraftsChanged();
  return draft;
}

export async function enqueueHarvestDraft(
  payload: HarvestDraftPayload,
  options?: { initialStatus?: "pending" | "failed"; lastError?: string }
): Promise<OfflineDraft> {
  const clientDraftId = payload.client_draft_id || makeUuid();
  const existing = await listOfflineDrafts();
  const dup = existing.find(
    (d) => d.kind === "record_harvest" && d.payload.client_draft_id === clientDraftId
  );

  const now = new Date();
  const draft: OfflineDraft = {
    id: dup?.id || `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind: "record_harvest",
    payload: {
      ...payload,
      client_draft_id: clientDraftId,
    },
    created_at: dup?.created_at || now.toISOString(),
    expires_at: dup?.expires_at || new Date(now.getTime() + RETENTION_MS).toISOString(),
    status: options?.initialStatus || "pending",
    ...(options?.lastError ? { last_error: options.lastError, last_attempt_at: now.toISOString() } : {}),
  };

  await idbPut(draft);
  notifyDraftsChanged();
  return draft;
}

export async function removeOfflineDraft(id: string): Promise<void> {
  await idbDelete(id);
  notifyDraftsChanged();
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

export function isAmbiguousGatewayStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504 || status === 408;
}

const TAB_ID = makeUuid();

async function withCrossTabSyncLock<T>(
  onBusy: () => Promise<T>,
  fn: () => Promise<T>
): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks?.request) {
    return navigator.locks.request(
      "soily_offline_sync_lock",
      { ifAvailable: true },
      async (lock) => {
        if (!lock) return onBusy();
        return fn();
      }
    );
  }

  // Lease fallback for browsers without Web Locks API
  const now = Date.now();
  try {
    const rawLease = window.localStorage.getItem(CROSS_TAB_LEASE_KEY);
    if (rawLease) {
      const lease = JSON.parse(rawLease) as { tabId?: string; expiresAt?: number };
      if (lease.tabId && lease.tabId !== TAB_ID && (lease.expiresAt || 0) > now) {
        return onBusy();
      }
    }
    window.localStorage.setItem(
      CROSS_TAB_LEASE_KEY,
      JSON.stringify({ tabId: TAB_ID, expiresAt: now + 30_000 })
    );
  } catch {
    // Proceed cleanly even if localStorage lease fails
  }

  try {
    return await fn();
  } finally {
    try {
      const rawLease = window.localStorage.getItem(CROSS_TAB_LEASE_KEY);
      if (rawLease) {
        const lease = JSON.parse(rawLease) as { tabId?: string };
        if (lease.tabId === TAB_ID) {
          window.localStorage.removeItem(CROSS_TAB_LEASE_KEY);
        }
      }
    } catch {
      // Ignore
    }
  }
}

const activeSyncingDraftIds = new Set<string>();
let syncInFlight: Promise<{ synced: number; failed: number; remaining: number }> | null = null;

export async function syncOfflineDrafts(): Promise<{
  synced: number;
  failed: number;
  remaining: number;
}> {
  if (syncInFlight) return syncInFlight;

  const run = withCrossTabSyncLock(
    async () => {
      const all = await listOfflineDrafts();
      return { synced: 0, failed: 0, remaining: all.length };
    },
    async () => {
      const drafts = await listOfflineDrafts();
      if (drafts.length === 0) return { synced: 0, failed: 0, remaining: 0 };

      let synced = 0;
      let failed = 0;

      for (const draft of drafts) {
        let currentDraft: OfflineDraft = draft;
        activeSyncingDraftIds.add(currentDraft.id);
        notifyDraftsChanged();

        try {
          if (currentDraft.kind === "register_plot") {
            let photoPath = currentDraft.payload.photo_storage_path;
            const idemKey = currentDraft.payload.client_draft_id || currentDraft.id;

            if (!photoPath && currentDraft.payload.photo_data_url) {
              const form = new FormData();
              form.append(
                "file",
                dataUrlToBlob(currentDraft.payload.photo_data_url),
                "soil-photo.jpg"
              );
              const upRes = await fetch("/api/media/upload", {
                method: "POST",
                headers: { "x-idempotency-key": `media:${idemKey}` },
                body: form,
              });
              if (!upRes.ok) throw new Error(`Photo upload failed (${upRes.status})`);
              const upJson = (await upRes.json()) as { storage_path: string };
              photoPath = upJson.storage_path;

              // Persist uploaded photo_storage_path to IndexedDB immediately BEFORE POST /api/plots
              currentDraft = {
                ...currentDraft,
                payload: {
                  ...currentDraft.payload,
                  photo_storage_path: photoPath,
                  photo_data_url: undefined,
                },
              };
              await idbPut(currentDraft);
            }

            const {
              photo_data_url: _,
              photo_omitted_size: _omitSize,
              photo_omitted_consent: _omitConsent,
              photo_expired: _exp,
              local_photo_consent: _consent,
              ...apiPayload
            } = currentDraft.payload;

            const res = await fetch("/api/plots", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-idempotency-key": idemKey,
              },
              body: JSON.stringify({
                ...apiPayload,
                client_draft_id: idemKey,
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

            // Persist deletion of this completed draft immediately before moving to the next
            await idbDelete(currentDraft.id);
            synced += 1;
            notifyDraftsChanged();
          } else {
            const idemKey = currentDraft.payload.client_draft_id || currentDraft.id;
            const { plot_id, plot_name: _, ...bodyPayload } = currentDraft.payload;
            const res = await fetch(`/api/plots/${plot_id}/harvest`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-idempotency-key": idemKey,
              },
              body: JSON.stringify({
                ...bodyPayload,
                client_draft_id: idemKey,
              }),
            });
            if (res.status === 401) {
              throw new Error("Session expired — sign in to sync drafts");
            }
            if (!res.ok) {
              const body = (await res.json().catch(() => ({}))) as { error?: string };
              throw new Error(body.error || `Sync failed (${res.status})`);
            }

            await idbDelete(currentDraft.id);
            synced += 1;
            notifyDraftsChanged();
          }
        } catch (err) {
          failed += 1;
          const failedDraft: OfflineDraft = {
            ...currentDraft,
            status: "failed",
            last_error: err instanceof Error ? err.message : "Sync failed",
            last_attempt_at: new Date().toISOString(),
          };
          await idbPut(failedDraft).catch(() => {});
          notifyDraftsChanged();
        } finally {
          activeSyncingDraftIds.delete(currentDraft.id);
        }
      }

      const after = await listOfflineDrafts();
      return { synced, failed, remaining: after.length };
    }
  ).finally(() => {
    syncInFlight = null;
  });

  syncInFlight = run;
  return run;
}
