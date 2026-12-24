"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Mic, Sprout, X } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { ArtifactHarvestTab } from "@/components/artifacts/ArtifactHarvestTab";
import { ArtifactMapTab } from "@/components/artifacts/ArtifactMapTab";
import {
  ArtifactPanel,
  type ArtifactTabId,
} from "@/components/artifacts/ArtifactPanel";
import { ArtifactPlanTab } from "@/components/artifacts/ArtifactPlanTab";
import { ArtifactSoilTab } from "@/components/artifacts/ArtifactSoilTab";
import { ArtifactWatchTab } from "@/components/artifacts/ArtifactWatchTab";
import { type ComposerActionId } from "@/components/chat/ActionMenu";
import { Composer } from "@/components/chat/Composer";
import { MessageBubble } from "@/components/chat/MessageBubble";
import { ActivityModal } from "@/components/modals/ActivityModal";
import { ChannelLinkModal } from "@/components/modals/ChannelLinkModal";
import { HarvestModal } from "@/components/modals/HarvestModal";
import { WorkspaceShell } from "@/components/workspace/WorkspaceShell";
import { compressImageFile } from "@/lib/image-compress";
import type {
  ChannelLink,
  HarvestRecord,
  Plot,
  PlotEvent,
  PlotHarvestSummary,
  PlotIndicator,
  PlotMedia,
  PlotMessage,
  Season,
  SeasonActivity,
  SeasonPlan,
  SeasonProductionRow,
  SoilCalibration,
  SoilSnapshot,
  ThisWeekSummary,
  WatchAlertType,
} from "@/lib/types";

interface PlotWorkspaceProps {
  plotId: string;
  defaultTab?: ArtifactTabId;
}

export function PlotWorkspace({ plotId: id, defaultTab = "plan" }: PlotWorkspaceProps) {
  const { user, dict, language, config } = useApp();
  const router = useRouter();

  const isAgent = user?.role === "agent";

  const [loading, setLoading] = useState(true);
  const [plot, setPlot] = useState<Plot | null>(null);
  const [snapshot, setSnapshot] = useState<SoilSnapshot | null>(null);
  const [plan, setPlan] = useState<SeasonPlan | null>(null);
  const [harvests, setHarvests] = useState<HarvestRecord[]>([]);
  const [harvestSummary, setHarvestSummary] = useState<PlotHarvestSummary | null>(null);
  const [seasonComparison, setSeasonComparison] = useState<SeasonProductionRow[]>([]);
  const [media, setMedia] = useState<PlotMedia[]>([]);
  const [messages, setMessages] = useState<PlotMessage[]>([]);
  const [events, setEvents] = useState<PlotEvent[]>([]);
  const [activities, setActivities] = useState<SeasonActivity[]>([]);
  const [indicators, setIndicators] = useState<PlotIndicator[]>([]);
  const [thisWeek, setThisWeek] = useState<ThisWeekSummary | null>(null);
  const [channelLinks, setChannelLinks] = useState<ChannelLink[]>([]);
  const [calibrations, setCalibrations] = useState<SoilCalibration[]>([]);

  const [activeTab, setActiveTab] = useState<ArtifactTabId>(defaultTab);
  const [aiOpen, setAiOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [workingData, setWorkingData] = useState(false);
  const [focusedAlertId, setFocusedAlertId] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [harvestModalOpen, setHarvestModalOpen] = useState(false);
  const [activityModalOpen, setActivityModalOpen] = useState(false);
  const [channelModalOpen, setChannelModalOpen] = useState(false);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const fetchSnapshot = useCallback(
    async (force = false) => {
      const res = await fetch(`/api/plots/${id}/snapshot`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force, reanalyzePhoto: force }),
      });
      if (res.ok) {
        const data = (await res.json()) as { snapshot: SoilSnapshot };
        setSnapshot(data.snapshot);
        return data.snapshot;
      }
      return null;
    },
    [id]
  );

  const fetchPlan = useCallback(
    async (season: Season = "Meher") => {
      const res = await fetch(`/api/plots/${id}/plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          season,
          year: new Date().getFullYear(),
          language,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { plan: SeasonPlan };
        setPlan(data.plan);
        return data.plan;
      }
      return null;
    },
    [id, language]
  );

  const loadPlot = useCallback(async () => {
    try {
      const res = await fetch(`/api/plots/${id}?lang=${encodeURIComponent(language)}`, {
        cache: "no-store",
      });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (res.status === 403) {
        router.replace("/partner");
        return;
      }
      if (!res.ok) {
        setLoading(false);
        return;
      }
      const data = (await res.json()) as {
        plot: Plot;
        snapshot: SoilSnapshot | null;
        plan: SeasonPlan | null;
        harvests: HarvestRecord[];
        harvest_summary?: PlotHarvestSummary;
        season_comparison?: SeasonProductionRow[];
        media: PlotMedia[];
        messages: PlotMessage[];
        events: PlotEvent[];
        activities: SeasonActivity[];
        indicators: PlotIndicator[];
        this_week: ThisWeekSummary | null;
        channel_links: ChannelLink[];
        calibrations: SoilCalibration[];
      };

      setPlot(data.plot);
      setSnapshot(data.snapshot);
      setPlan(data.plan);
      setHarvests(data.harvests || []);
      setHarvestSummary(data.harvest_summary ?? null);
      setSeasonComparison(data.season_comparison || []);
      setMedia(data.media || []);
      setMessages(data.messages || []);
      setEvents(data.events || []);
      setActivities(data.activities || []);
      setIndicators(data.indicators || []);
      setThisWeek(data.this_week ?? null);
      setChannelLinks(data.channel_links || []);
      setCalibrations(data.calibrations || []);

      if (!data.snapshot) {
        void fetchSnapshot(false).then(() => {
          if (!data.plan) void fetchPlan("Meher");
        });
      } else if (!data.plan) {
        void fetchPlan("Meher");
      }
    } finally {
      setLoading(false);
    }
  }, [id, language, router, fetchSnapshot, fetchPlan]);

  useEffect(() => {
    void loadPlot();
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const art = params.get("artifact") as ArtifactTabId | null;
      const alertParam = params.get("alertId");
      if (art && ["map", "soil", "plan", "watch", "harvest"].includes(art)) {
        setActiveTab(art);
      } else {
        setActiveTab(defaultTab);
      }
      if (alertParam || params.get("ask") === "1") {
        if (alertParam) setFocusedAlertId(alertParam);
        setAiOpen(true);
      }
    }
  }, [loadPlot, defaultTab]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, sending, aiOpen]);

  const askText = async (question: string, overrideAlertId?: string | null) => {
    const trimmed = question.trim();
    if (!trimmed || sending) return;
    setAiOpen(true);
    setSending(true);
    setChatError(null);
    const activeAlertId = overrideAlertId !== undefined ? overrideAlertId : focusedAlertId;

    const tempId = `temp-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: tempId,
        owner_id: "",
        plot_id: id,
        role: "user",
        text: trimmed,
        language,
        created_at: new Date().toISOString(),
      },
    ]);

    try {
      const res = await fetch(`/api/plots/${id}/explain`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          language,
          withAudio: true,
          ...(activeAlertId ? { alertId: activeAlertId } : {}),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          userMessage: PlotMessage;
          assistantMessage: PlotMessage;
        };
        setMessages((prev) => [
          ...prev.filter((m) => m.id !== tempId),
          data.userMessage,
          data.assistantMessage,
        ]);
        if (overrideAlertId !== undefined) setFocusedAlertId(null);
      } else {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setChatError("Could not get an answer right now. Please try again.");
      }
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setChatError("Network error. Please try again.");
    } finally {
      setSending(false);
    }
  };

  const askVoice = async (audioBlob: Blob) => {
    if (sending) return;
    setAiOpen(true);
    setSending(true);
    setChatError(null);
    try {
      const form = new FormData();
      form.append("audio", audioBlob, audioBlob.type.includes("mp4") ? "q.mp4" : "q.webm");
      form.append("language", language);
      if (focusedAlertId) form.append("alertId", focusedAlertId);
      const res = await fetch(`/api/plots/${id}/explain`, {
        method: "POST",
        body: form,
      });
      if (res.ok) {
        const data = (await res.json()) as {
          userMessage: PlotMessage;
          assistantMessage: PlotMessage;
        };
        setMessages((prev) => [...prev, data.userMessage, data.assistantMessage]);
      } else {
        setChatError("Voice transcription failed. Try typing instead.");
      }
    } finally {
      setSending(false);
    }
  };

  const handleAction = (action: ComposerActionId) => {
    if (action === "harvest") setHarvestModalOpen(true);
    else if (action === "activity") setActivityModalOpen(true);
    else if (action === "calibration") {
      setActiveTab("soil");
      if (!isAgent) setAiOpen(false);
    } else if (action === "channels") setChannelModalOpen(true);
    else if (action === "photo") photoInputRef.current?.click();
  };

  const handlePhotoUpload = async (file: File) => {
    setWorkingData(true);
    try {
      const compressed = await compressImageFile(file);
      const form = new FormData();
      form.append("file", compressed.blob, "soil-photo.jpg");
      const up = await fetch("/api/media/upload", { method: "POST", body: form });
      if (up.ok) {
        await fetchSnapshot(true);
        setActiveTab("soil");
        showToast("Soil photo analyzed (indicative cues only).");
      }
    } finally {
      setWorkingData(false);
    }
  };

  const handleRunWatch = async () => {
    setWorkingData(true);
    try {
      const res = await fetch(`/api/plots/${id}/watch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "daily", language }),
      });
      if (res.ok) {
        await loadPlot();
        showToast("Watch check updated.");
      }
    } finally {
      setWorkingData(false);
    }
  };

  const handleToggleMute = async (type: WatchAlertType) => {
    if (!plot) return;
    const current = new Set<WatchAlertType>(plot.muted_alert_types || []);
    if (current.has(type)) current.delete(type);
    else current.add(type);
    const res = await fetch(`/api/plots/${id}/watch`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ muted_alert_types: Array.from(current) }),
    });
    if (res.ok) {
      const data = (await res.json()) as { plot: Plot };
      setPlot(data.plot);
    }
  };

  const latestWatchAlert =
    events.find((e) => ["dry_spell", "heavy_rain", "vegetation_drop"].includes(e.event_type)) ||
    null;
  const soilPhoto = media.find((m) => m.kind === "soil_photo" && m.storage_path);

  const quickChips = [
    {
      label: dict.explain.quickChips.whyCrop,
      testId: "chip-why-crop",
      onClick: () => void askText(dict.explain.quickChips.whyCrop),
    },
    {
      label: dict.explain.quickChips.soilMean,
      testId: "chip-soil-mean",
      onClick: () => void askText(dict.explain.quickChips.soilMean),
    },
    {
      label: dict.explain.quickChips.harvestSummary,
      testId: "chip-harvest-summary",
      onClick: () => void askText(dict.explain.quickChips.harvestSummary),
    },
    ...(latestWatchAlert
      ? [
          {
            label: dict.watch.whyAlert,
            testId: "ask-why-alert-btn",
            onClick: () => void askText(dict.watch.whyAlert, latestWatchAlert.id),
          },
        ]
      : []),
  ];

  // Grounded "Ask Soilly" AI Assistant Drawer (on demand for all roles, voice-first)
  const aiDrawerContent = plot ? (
    <div className="flex h-full w-full flex-col">
      <div
        className="flex h-[54px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4"
        style={{ backgroundColor: "var(--bg-elevated)" }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
            style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
          >
            <Sprout className="h-4 w-4" />
          </span>
          <div className="min-w-0 leading-tight">
            <p className="truncate text-[14px] font-semibold" style={{ color: "var(--text-primary)" }}>
              {dict.roleUi.askAiBtn}
            </p>
            <p className="truncate text-[11px]" style={{ color: "var(--text-muted)" }}>
              {plot.name}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setAiOpen(false)}
          aria-label="Close Ask Soilly"
          className="btn-ghost flex h-8 w-8 items-center justify-center rounded-full"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div data-testid="explain-messages" className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        {!config.rulesValidated && (
          <div
            data-testid="explain-sample-warning"
            className="rounded-xl px-3 py-2 text-[11.5px] font-medium"
            style={{ backgroundColor: "var(--warn-soft)", color: "var(--warn)" }}
          >
            {dict.app.demoBanner}
          </div>
        )}
        {messages.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <p className="text-[14px] font-medium" style={{ color: "var(--text-primary)" }}>
              {dict.explain.title}
            </p>
            <p className="text-[13px] max-w-xs mx-auto leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              {dict.explain.subtitle}
            </p>
          </div>
        ) : (
          messages.map((m) => (
            <MessageBubble key={m.id} message={m} plotId={plot.id} screen="explain" />
          ))
        )}

        {sending && (
          <div className="flex items-center gap-2 text-[13px]" style={{ color: "var(--text-muted)" }}>
            <Loader2 className="h-4 w-4 animate-spin" style={{ color: "var(--accent)" }} />
            <span>{dict.app.loading}</span>
          </div>
        )}

        {chatError && (
          <p
            role="alert"
            className="rounded-xl px-3.5 py-2.5 text-[13px]"
            style={{ backgroundColor: "var(--danger-soft)", color: "var(--danger)" }}
          >
            {chatError}
          </p>
        )}
        <div ref={bottomRef} />
      </div>

      <Composer
        placeholder={dict.explain.inputPlaceholder}
        busy={sending}
        showActionMenu
        quickChips={quickChips}
        onSendText={(t) => askText(t)}
        onSendVoice={askVoice}
        onAction={handleAction}
      />
    </div>
  ) : null;

  return (
    <WorkspaceShell
      title={plot?.name || dict.app.loading}
      subtitle={
        plot
          ? `${isAgent && plot.farmer_name ? `${plot.farmer_name} · ` : ""}${plot.area_ha} ${dict.home.areaUnit}${plot.last_crop ? ` · ${plot.last_crop}` : ""}`
          : undefined
      }
      aiDrawer={aiDrawerContent}
      aiOpen={aiOpen}
      onToggleAi={() => setAiOpen((v) => !v)}
      showAiToggle={Boolean(plot)}
      allowAiSplitResize={isAgent}
      scrollableMain={false}
    >
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handlePhotoUpload(file);
          e.target.value = "";
        }}
      />

      {loading ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-[14px]" style={{ color: "var(--text-muted)" }}>
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>{dict.app.loading}</span>
        </div>
      ) : !plot ? (
        <div className="flex flex-1 items-center justify-center p-6 text-[14px]" style={{ color: "var(--text-muted)" }}>
          Plot not found.
        </div>
      ) : (
        <div className="relative flex min-h-0 flex-1 flex-col">
          {toast && (
            <div
              className="fixed top-16 left-1/2 -translate-x-1/2 z-50 rounded-full px-4 py-1.5 text-[12.5px] font-medium shadow-lg"
              style={{ backgroundColor: "var(--text-primary)", color: "var(--bg-canvas)" }}
            >
              {toast}
            </div>
          )}

          {/* Primary Stage: Full spacious Plot View */}
          <ArtifactPanel activeTab={activeTab} onTabChange={setActiveTab}>
            {activeTab === "plan" && (
              <ArtifactPlanTab
                key={`plan-${plot.id}`}
                plan={plan}
                thisWeek={thisWeek}
                latestAlert={latestWatchAlert}
                busy={workingData}
                onGeneratePlan={async (season) => {
                  setWorkingData(true);
                  try {
                    await fetchPlan(season);
                  } finally {
                    setWorkingData(false);
                  }
                }}
                onAskWhy={(q, alertId) => void askText(q, alertId)}
                onOpenHarvest={() => setHarvestModalOpen(true)}
                onOpenWatch={() => setActiveTab("watch")}
              />
            )}

            {activeTab === "soil" && (
              <ArtifactSoilTab
                key={`soil-${plot.id}`}
                plotId={plot.id}
                snapshot={snapshot}
                calibrations={calibrations}
                photoPath={soilPhoto?.storage_path ?? null}
                isAgent={isAgent}
                busy={workingData}
                onRefreshSnapshot={async () => {
                  setWorkingData(true);
                  try {
                    await fetchSnapshot(true);
                  } finally {
                    setWorkingData(false);
                  }
                }}
                onSnapshotUpdated={(s) => setSnapshot(s)}
                onCalibrationAdded={(cal) => setCalibrations((prev) => [cal, ...prev])}
                onUploadPhotoClick={() => photoInputRef.current?.click()}
              />
            )}

            {activeTab === "watch" && (
              <ArtifactWatchTab
                key={`watch-${plot.id}`}
                plot={plot}
                thisWeek={thisWeek}
                indicators={indicators}
                events={events}
                activities={activities}
                busy={workingData}
                onRunWatch={handleRunWatch}
                onToggleMute={handleToggleMute}
                onOpenActivityModal={() => setActivityModalOpen(true)}
                onExplainAlert={(alertId) => {
                  setFocusedAlertId(alertId);
                  void askText(dict.watch.whyAlert, alertId);
                }}
              />
            )}

            {activeTab === "harvest" && (
              <ArtifactHarvestTab
                key={`harvest-${plot.id}`}
                plot={plot}
                harvests={harvests}
                harvestSummary={harvestSummary}
                seasonComparison={seasonComparison}
                onOpenHarvestModal={() => setHarvestModalOpen(true)}
              />
            )}

            {activeTab === "map" && (
              <ArtifactMapTab
                key={`map-${plot.id}`}
                plot={plot}
                isAgent={isAgent}
                channelLinks={channelLinks}
                busy={workingData}
                onPlotUpdated={(updated) => setPlot(updated)}
                onOpenChannels={() => setChannelModalOpen(true)}
                onRerunAll={async () => {
                  setWorkingData(true);
                  try {
                    await fetchSnapshot(true);
                    await fetchPlan(plan?.season || "Meher");
                    showToast("Soil snapshot & season plan refreshed.");
                  } finally {
                    setWorkingData(false);
                  }
                }}
              />
            )}
          </ArtifactPanel>

          {/* Prominent Voice-First Floating Action Button (especially vital for Farmers on mobile) */}
          {!aiOpen && (
            <button
              type="button"
              onClick={() => setAiOpen(true)}
              data-testid="floating-ask-soilly-btn"
              className="fixed bottom-5 right-5 z-30 inline-flex min-h-[50px] items-center gap-2.5 rounded-full px-5 shadow-xl transition hover:scale-[1.02] active:scale-[0.98] lg:hidden"
              style={{
                backgroundColor: "var(--accent)",
                color: "var(--accent-fg)",
              }}
            >
              <Mic className="h-4.5 w-4.5" />
              <span className="text-[14px] font-semibold">{dict.roleUi.askAiBtn}</span>
            </button>
          )}
        </div>
      )}

      {harvestModalOpen && plot && (
        <HarvestModal
          plot={plot}
          plan={plan}
          onClose={() => setHarvestModalOpen(false)}
          onSaved={(h, summary) => {
            setHarvests((prev) => [h, ...prev]);
            if (summary) setHarvestSummary(summary);
            setActiveTab("harvest");
            if (typeof window !== "undefined" && !window.matchMedia("(min-width: 1024px)").matches) {
              setAiOpen(false);
            }
            showToast(dict.harvest.saved);
          }}
        />
      )}

      {activityModalOpen && plot && (
        <ActivityModal
          plot={plot}
          plan={plan}
          onClose={() => setActivityModalOpen(false)}
          onSaved={(act) => {
            setActivities((prev) => [act, ...prev]);
            setActiveTab("watch");
            if (typeof window !== "undefined" && !window.matchMedia("(min-width: 1024px)").matches) {
              setAiOpen(false);
            }
            showToast("Activity logged.");
          }}
        />
      )}

      {channelModalOpen && plot && (
        <ChannelLinkModal
          plot={plot}
          links={channelLinks}
          onClose={() => setChannelModalOpen(false)}
          onUpdated={setChannelLinks}
        />
      )}
    </WorkspaceShell>
  );
}
