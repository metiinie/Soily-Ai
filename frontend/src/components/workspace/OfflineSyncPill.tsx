"use client";

import { CloudOff, RefreshCw, Wifi } from "lucide-react";
import { useApp } from "@/components/AppContext";

export function OfflineSyncPill({ compact = false }: { compact?: boolean }) {
  const { isOnline, pendingDraftsCount, syncingDrafts, syncNow, dict } = useApp();

  if (isOnline && pendingDraftsCount === 0 && !syncingDrafts) {
    return null;
  }

  const tone = isOnline
    ? { backgroundColor: "var(--accent-soft)", color: "var(--accent)" }
    : { backgroundColor: "var(--warn-soft)", color: "var(--warn)" };

  return (
    <div
      data-testid="sync-status-bar"
      className={`inline-flex items-center gap-1.5 rounded-full text-[11px] font-medium ${
        compact ? "px-2 py-0.5" : "px-2.5 py-1"
      }`}
      style={tone}
    >
      {isOnline ? <Wifi className="h-3 w-3 shrink-0" /> : <CloudOff className="h-3 w-3 shrink-0" />}
      <span className="whitespace-nowrap">
        {isOnline ? dict.app.syncOnline : dict.app.syncOffline}
        {pendingDraftsCount > 0 ? ` · ${pendingDraftsCount}` : ""}
      </span>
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
  );
}
