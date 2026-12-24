"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CloudOff, RefreshCw, Trash2, Wifi } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { listOfflineDrafts, removeOfflineDraft, type OfflineDraft } from "@/lib/offline-sync";

export function OfflineSyncPill({ compact = false }: { compact?: boolean }) {
  const { isOnline, pendingDraftsCount, syncingDrafts, syncNow, dict } = useApp();
  const [open, setOpen] = useState(false);
  const [drafts, setDrafts] = useState<OfflineDraft[]>([]);

  useEffect(() => {
    const refresh = () => setDrafts(listOfflineDrafts());
    refresh();
    window.addEventListener("soily-drafts-changed", refresh);
    return () => window.removeEventListener("soily-drafts-changed", refresh);
  }, []);

  if (isOnline && pendingDraftsCount === 0 && !syncingDrafts) {
    return null;
  }

  const hasFailed = drafts.some((d) => d.status === "failed");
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
            {isOnline ? dict.app.syncOnline : dict.app.syncOffline}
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

      {open && drafts.length > 0 && (
        <div
          data-testid="sync-drafts-popover"
          className="absolute right-0 mt-2 w-72 max-w-[90vw] rounded-2xl border border-[var(--border-strong)] p-3 shadow-xl z-50 space-y-2"
          style={{ backgroundColor: "var(--bg-elevated)", color: "var(--text-primary)" }}
        >
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            <span>{dict.home.pendingDraftsTitle}</span>
            <span>{drafts.length}</span>
          </div>

          <div className="max-h-56 overflow-y-auto divide-y divide-[var(--border-subtle)]">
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
                    Saved {new Date(d.created_at).toLocaleString()}
                  </p>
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
                      onClick={() => removeOfflineDraft(d.id)}
                      className="inline-flex items-center gap-0.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="h-3 w-3" /> Discard
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
