"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CloudUpload, Loader2, Plus, RefreshCw, Sprout } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { PlotWorkspace } from "@/components/workspace/PlotWorkspace";
import { WorkspaceShell } from "@/components/workspace/WorkspaceShell";
import { listOfflineDrafts, type OfflineDraft } from "@/lib/offline-sync";
import type { Plot } from "@/lib/types";

export default function HomePage() {
  const { dict, isOnline, syncingDrafts, syncNow } = useApp();
  const router = useRouter();
  const [plots, setPlots] = useState<Plot[]>([]);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<OfflineDraft[]>([]);

  const loadPlots = useCallback(async () => {
    try {
      const res = await fetch("/api/plots", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (res.status === 403) {
        router.replace("/partner");
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as { plots: Plot[] };
        setPlots(data.plots || []);
      }
    } catch {
      // Offline mode keeps existing state
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void listOfflineDrafts().then(setDrafts);
    void loadPlots();
    const onDraftsChanged = () => {
      void listOfflineDrafts().then(setDrafts);
      void loadPlots();
    };
    window.addEventListener("soily-drafts-changed", onDraftsChanged);
    return () => window.removeEventListener("soily-drafts-changed", onDraftsChanged);
  }, [loadPlots]);

  if (loading) {
    return (
      <WorkspaceShell>
        <div
          className="flex flex-1 items-center justify-center gap-2 text-[14px]"
          style={{ color: "var(--text-muted)" }}
        >
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>{dict.app.loading}</span>
        </div>
      </WorkspaceShell>
    );
  }

  // Directly render the full rich Plot Workspace on `/` so Soil, Plan, Watch, Harvest & Map are immediately visible
  if (plots.length > 0) {
    return <PlotWorkspace plotId={plots[0].id} defaultTab="plan" />;
  }

  // First-time user with zero plots
  return (
    <WorkspaceShell>
      <div className="flex min-h-full flex-col items-center justify-center px-4 py-12">
        <div className="w-full max-w-lg text-center space-y-6 animate-fade-up">
          <div
            className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl"
            style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
          >
            <Sprout className="h-7 w-7" />
          </div>
          <div className="space-y-2">
            <h1
              className="font-display text-[32px] font-normal tracking-tight"
              style={{ color: "var(--text-primary)" }}
            >
              {dict.home.emptyTitle}
            </h1>
            <p className="text-[15px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              {dict.home.emptyBody}
            </p>
          </div>

          {drafts.length > 0 && (
            <div
              data-testid="pending-drafts-card"
              className="mx-auto flex max-w-sm items-center justify-between gap-3 rounded-2xl px-4 py-3 text-[13px]"
              style={{ backgroundColor: "var(--warn-soft)", color: "var(--warn)" }}
            >
              <span className="inline-flex items-center gap-2">
                <CloudUpload className="h-4 w-4" />
                {drafts.length} {dict.home.pendingDraftsTitle}
              </span>
              {isOnline && (
                <button
                  type="button"
                  onClick={async () => {
                    await syncNow();
                    setDrafts(await listOfflineDrafts());
                    await loadPlots();
                  }}
                  disabled={syncingDrafts}
                  data-testid="home-sync-now-btn"
                  className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-[12px] font-semibold text-white"
                  style={{ backgroundColor: "var(--warn)" }}
                >
                  <RefreshCw className={`h-3 w-3 ${syncingDrafts ? "animate-spin" : ""}`} />
                  {dict.app.syncNow}
                </button>
              )}
            </div>
          )}

          <Link
            href="/plots/new"
            data-testid="home-register-first-plot"
            className="btn-primary inline-flex min-h-[48px] items-center gap-2 px-7 text-[15px]"
          >
            <Plus className="h-4.5 w-4.5" />
            <span>{dict.home.registerPlot}</span>
          </Link>
        </div>
      </div>
    </WorkspaceShell>
  );
}
