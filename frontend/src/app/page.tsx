"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CloudUpload,
  Plus,
  RefreshCw,
  Sprout,
} from "lucide-react";
import { useApp } from "@/components/AppContext";
import { Composer } from "@/components/chat/Composer";
import { WorkspaceShell } from "@/components/workspace/WorkspaceShell";
import { listOfflineDrafts, type OfflineDraft } from "@/lib/offline-sync";
import type { Plot } from "@/lib/types";

export default function HomePage() {
  const { user, dict, language, isOnline, syncingDrafts, syncNow } = useApp();
  const router = useRouter();
  const [plots, setPlots] = useState<Plot[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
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
    setDrafts(listOfflineDrafts());
    void loadPlots();
    const onDraftsChanged = () => {
      setDrafts(listOfflineDrafts());
      if (navigator.onLine) void loadPlots();
    };
    window.addEventListener("soily-drafts-changed", onDraftsChanged);
    return () => window.removeEventListener("soily-drafts-changed", onDraftsChanged);
  }, [loadPlots]);

  const latestPlot = plots[0] || null;
  const needsVisitPlot = plots.find((p) => p.needs_visit) || null;
  const firstName = (user?.full_name || user?.email || "").split(/\s+|@/)[0];

  const handleHeroSend = async (prompt: string) => {
    if (!latestPlot) {
      router.push("/plots/new");
      return;
    }
    setSending(true);
    try {
      await fetch(`/api/plots/${latestPlot.id}/explain`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: prompt, language, withAudio: true }),
      });
      router.push(`/plots/${latestPlot.id}`);
    } finally {
      setSending(false);
    }
  };

  const handleHeroVoice = async (audioBlob: Blob) => {
    if (!latestPlot) {
      router.push("/plots/new");
      return;
    }
    setSending(true);
    try {
      const form = new FormData();
      form.append("audio", audioBlob, audioBlob.type.includes("mp4") ? "q.mp4" : "q.webm");
      form.append("language", language);
      await fetch(`/api/plots/${latestPlot.id}/explain`, { method: "POST", body: form });
      router.push(`/plots/${latestPlot.id}`);
    } finally {
      setSending(false);
    }
  };

  return (
    <WorkspaceShell>
      <div className="flex min-h-full flex-col items-center justify-center px-4 sm:px-6 pb-16 pt-6">
        <div className="w-full max-w-[740px] space-y-6 animate-fade-up">
          {/* Warm editorial serif greeting — pure Claude/ChatGPT stillness */}
          <div className="text-center space-y-2 pb-1">
            <div className="inline-flex items-center justify-center gap-2.5">
              <Sprout className="h-6 w-6" style={{ color: "var(--accent)" }} />
              <h1
                className="font-display text-[30px] sm:text-[38px] font-normal tracking-tight leading-tight"
                style={{ color: "var(--text-primary)" }}
              >
                {firstName
                  ? `Good to see you, ${firstName}`
                  : "How can I help your farm today?"}
              </h1>
            </div>
            {latestPlot && (
              <p className="text-[13px]" style={{ color: "var(--text-muted)" }}>
                Asking about{" "}
                <Link
                  href={`/plots/${latestPlot.id}`}
                  className="underline decoration-[var(--border-strong)] underline-offset-4 hover:text-[var(--text-primary)] transition"
                >
                  {latestPlot.name}
                </Link>
              </p>
            )}
          </div>

          {/* Pending offline drafts strip */}
          {drafts.length > 0 && (
            <div
              data-testid="pending-drafts-card"
              className="mx-auto flex max-w-md items-center justify-between gap-3 rounded-full px-4 py-2 text-[12.5px]"
              style={{ backgroundColor: "var(--warn-soft)", color: "var(--warn)" }}
            >
              <span className="inline-flex items-center gap-1.5">
                <CloudUpload className="h-3.5 w-3.5" />
                {drafts.length} offline draft(s)
              </span>
              {isOnline && (
                <button
                  type="button"
                  onClick={async () => {
                    await syncNow();
                    setDrafts(listOfflineDrafts());
                    await loadPlots();
                  }}
                  disabled={syncingDrafts}
                  data-testid="home-sync-now-btn"
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white"
                  style={{ backgroundColor: "var(--warn)" }}
                >
                  <RefreshCw className={`h-3 w-3 ${syncingDrafts ? "animate-spin" : ""}`} />
                  {dict.app.syncNow}
                </button>
              )}
            </div>
          )}

          {/* Centered hero pill composer */}
          <Composer
            variant="hero"
            busy={sending}
            placeholder={
              latestPlot
                ? `Ask about ${latestPlot.name}, soil, weather, or harvest...`
                : "Register your first plot to get started..."
            }
            onSendText={handleHeroSend}
            onSendVoice={handleHeroVoice}
            footnote={null}
          />

          {/* Quiet pill shortcuts — zero box grid */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {latestPlot && (
              <>
                <Link
                  href={`/plots/${latestPlot.id}`}
                  data-testid="home-open-latest-plot"
                  className="pill-chip inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-medium"
                >
                  <Sprout className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                  <span>{latestPlot.name}</span>
                </Link>
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void handleHeroSend(dict.explain.quickChips.whyCrop)}
                  className="pill-chip px-3.5 py-1.5 text-[12.5px]"
                >
                  {dict.explain.quickChips.whyCrop}
                </button>
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void handleHeroSend(dict.explain.quickChips.soilMean)}
                  className="pill-chip px-3.5 py-1.5 text-[12.5px]"
                >
                  {dict.explain.quickChips.soilMean}
                </button>
              </>
            )}

            <Link
              href="/plots/new"
              className="pill-chip inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-medium"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{dict.home.registerPlot}</span>
            </Link>

            {needsVisitPlot && (
              <Link
                href={`/plots/${needsVisitPlot.id}`}
                className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium"
                style={{ backgroundColor: "var(--warn-soft)", color: "var(--warn)" }}
              >
                <AlertCircle className="h-3.5 w-3.5" />
                <span>{needsVisitPlot.name}</span>
              </Link>
            )}
          </div>

          {!loading && plots.length === 0 && (
            <p className="text-center text-[12.5px]" style={{ color: "var(--text-muted)" }}>
              {dict.home.emptyBody}
            </p>
          )}
        </div>
      </div>
    </WorkspaceShell>
  );
}
