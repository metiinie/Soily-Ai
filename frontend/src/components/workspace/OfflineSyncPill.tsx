"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CloudOff, RefreshCw, Trash2, Wifi } from "lucide-react";
import { useApp } from "@/components/AppContext";
import {
  clearLastOfflineStorageError,
  getLastOfflineStorageError,
  listOfflineDrafts,
  removeOfflineDraft,
  type OfflineDraft,
} from "@/lib/offline-sync";

export function OfflineSyncPill({ compact = false }: { compact?: boolean }) {
  const { isOnline, pendingDraftsCount, syncingDrafts, syncNow, dict } = useApp();
  const [open, setOpen] = useState(false);
  const [drafts, setDrafts] = useState<OfflineDraft[]>([]);
  const [storageError, setStorageError] = useState<string | null>(null);

  useEffect(() => {
    const refresh = () => {
      void listOfflineDrafts().then(setDrafts);
      setStorageError(getLastOfflineStorageError());
    };
    const onStorageErr = (ev: Event) => {
      const detail = (ev as CustomEvent<{ message?: string }>).detail;
      setStorageError(detail?.message || getLastOfflineStorageError());
      setOpen(true);
    };
    refresh();
    window.addEventListener("soily-drafts-changed", refresh);
    window.addEventListener("soily-storage-error", onStorageErr);
    return () => {
      window.removeEventListener("soily-drafts-changed", refresh);
      window.removeEventListener("soily-storage-error", onStorageErr);
    };
  }, []);

  if (isOnline && pendingDraftsCount === 0 && !syncingDrafts && !storageError) {
    return null;
  }

  const hasFailed = drafts.some((d) => d.status === "failed") || Boolean(storageError);
  const tone =
    !isOnline || hasFailed
      ? { backgroundColor: "var(--warn-soft)", color: "var(--warn)" }
      : { backgroundColor: "var(--accent-soft)", color: "var(--accent)" };

  return (
    <div className="relative">
      <div
        data-testid="sync-status-bar"
        className={`inline-flex items-center gap-1.5 rounded-full text-[11px] font-medium ${
          compact ? "px-2 py-0.5" : "px-2.5 py-1"
        }`}
        style={tone}
      >
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          data-testid="sync-details-toggle"
          className="inline-flex items-center gap-1 whitespace-nowrap"
          aria-expanded={open}
        >
          {hasFailed ? (
            <AlertCircle className="h-3 w-3 shrink-0" />
          ) : isOnline ? (
            <Wifi className="h-3 w-3 shrink-0" />
          ) : (
            <CloudOff className="h-3 w-3 shrink-0" />
          )}
          <span>
            {storageError
              ? "Storage error"
              : isOnline
                ? dict.app.syncOnline
                : dict.app.syncOffline}
            {pendingDraftsCount > 0 ? ` · ${pendingDraftsCount}` : ""}
          </span>
        </button>

        {isOnline && pendingDraftsCount > 0 && (
          <button
            type="button"
            onClick={() => void syncNow()}
            disabled={syncingDrafts}
            data-testid="header-sync-now-btn"
            className="ml-0.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
            style={{ backgroundColor: "var(--accent)", color: "var(--accent-fg)" }}
          >
            <RefreshCw className={`h-2.5 w-2.5 ${syncingDrafts ? "animate-spin" : ""}`} />
            <span>{syncingDrafts ? dict.app.syncing : dict.app.syncNow}</span>
          </button>
        )}
      </div>

      {open && (drafts.length > 0 || storageError) && (
        <div
          data-testid="sync-drafts-popover"
          className="fixed inset-x-3 top-[60px] sm:inset-x-auto sm:absolute sm:right-0 sm:top-full sm:mt-2 sm:w-80 rounded-2xl border border-[var(--border-strong)] p-3 shadow-xl z-50 space-y-2"
          style={{ backgroundColor: "var(--bg-elevated)", color: "var(--text-primary)" }}
        >
          {storageError && (
            <div
              role="alert"
              data-testid="offline-storage-error-banner"
              className="rounded-xl p-2 text-[11px] space-y-1"
              style={{ backgroundColor: "var(--danger-soft)", color: "var(--danger)" }}
            >
              <p className="font-semibold">{storageError}</p>
              <button
                type="button"
                onClick={() => {
                  clearLastOfflineStorageError();
                  setStorageError(null);
                }}
                className="underline text-[10px]"
              >
                Dismiss
              </button>
            </div>
          )}

          {drafts.length > 0 && (
            <>
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <span>{dict.home.pendingDraftsTitle}</span>
                <span>{drafts.length}</span>
              </div>

              <div className="max-h-60 overflow-y-auto divide-y divide-[var(--border-subtle)]">
                {drafts.map((d) => {
                  const title =
                    d.kind === "register_plot"
                      ? d.payload.name
                      : `${d.payload.plot_name || "Plot"} (${d.payload.crop})`;
                  return (
                    <div key={d.id} className="py-2 space-y-1 text-[12px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium truncate">{title}</span>
                        <span
                          data-testid={`draft-status-${d.status}`}
                          className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase shrink-0"
                          style={
                            d.status === "failed"
                              ? { backgroundColor: "var(--danger-soft)", color: "var(--danger)" }
                              : { backgroundColor: "var(--warn-soft)", color: "var(--warn)" }
                          }
                        >
                          {d.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Saved {new Date(d.created_at).toLocaleString()} · Retains until{" "}
                        {new Date(d.expires_at).toLocaleDateString()}
                      </p>
                      {d.kind === "register_plot" && d.payload.photo_omitted_consent && (
                        <p className="text-[11px]" style={{ color: "var(--warn)" }}>
                          Soil photo omitted (offline storage consent not granted).
                        </p>
                      )}
                      {d.kind === "register_plot" && d.payload.photo_omitted_size && (
                        <p className="text-[11px]" style={{ color: "var(--warn)" }}>
                          Soil photo exceeded 1.5 MB offline limit; plot details saved safely.
                        </p>
                      )}
                      {d.kind === "register_plot" && d.payload.photo_expired && (
                        <p className="text-[11px]" style={{ color: "var(--warn)" }}>
                          Local photo expired after retention window; plot text preserved.
                        </p>
                      )}
                      {d.last_error && (
                        <p
                          data-testid="draft-last-error"
                          className="text-[11px]"
                          style={{ color: "var(--danger)" }}
                        >
                          {d.last_error}
                        </p>
                      )}
                      <div className="flex items-center gap-2 pt-0.5">
                        {isOnline && (
                          <button
                            type="button"
                            onClick={() => void syncNow()}
                            disabled={syncingDrafts}
                            data-testid="draft-retry-btn"
                            className="text-[11px] font-semibold underline"
                            style={{ color: "var(--accent)" }}
                          >
                            Retry
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void removeOfflineDraft(d.id)}
                          className="inline-flex items-center gap-0.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--danger)]"
                        >
                          <Trash2 className="h-3 w-3" /> Discard
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
