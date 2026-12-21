"use client";

import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  CloudRain,
  FlaskConical,
  Loader2,
  MapPin,
  Sprout,
  Wheat,
} from "lucide-react";
import { useApp } from "@/components/AppContext";
import { ArtifactHarvestTab } from "@/components/artifacts/ArtifactHarvestTab";
import { ArtifactMapTab } from "@/components/artifacts/ArtifactMapTab";
import { ArtifactPanel } from "@/components/artifacts/ArtifactPanel";
import { ArtifactPlanTab } from "@/components/artifacts/ArtifactPlanTab";
import { ArtifactSoilTab } from "@/components/artifacts/ArtifactSoilTab";
import { ArtifactWatchTab } from "@/components/artifacts/ArtifactWatchTab";
import { type ComposerActionId } from "@/components/chat/ActionMenu";
import { Composer } from "@/components/chat/Composer";
import {
  InlineArtifactCard,
  type ArtifactTabId,
} from "@/components/chat/InlineArtifactCard";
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

export default function PlotWorkspacePage() {
  const { id } = useParams<{ id: string }>();
  const { dict, language } = useApp();
  const router = useRouter();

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

  // Panel stays closed by default so the conversation breathes like Claude / ChatGPT
  const [artifactOpen, setArtifactOpen] = useState(false);
  const [artifactTab, setArtifactTab] = useState<ArtifactTabId>("plan");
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

  const openArtifact = (tab: ArtifactTabId) => {
    setArtifactTab(tab);
    setArtifactOpen(true);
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
      if (art && ["map", "soil", "plan", "watch", "harvest"].includes(art)) {
        setArtifactTab(art);
        setArtifactOpen(true);
      }
    }
  }, [loadPlot]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, sending]);

  const askText = async (question: string, overrideAlertId?: string | null) => {
    const trimmed = question.trim();
    if (!trimmed || sending) return;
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
    else if (action === "calibration") openArtifact("soil");
    else if (action === "channels") setChannelModalOpen(true);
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
        openArtifact("soil");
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

  // Quiet TopBar quick-jump pills on large screens
  const topTabs: Array<{ id: ArtifactTabId; label: string; icon: typeof MapPin }> = [
    { id: "map", label: "Plot", icon: MapPin },
    { id: "soil", label: "Soil", icon: FlaskConical },
    { id: "plan", label: "Plan", icon: Sprout },
    { id: "watch", label: "Watch", icon: CloudRain },
    { id: "harvest", label: "Harvest", icon: Wheat },
  ];

  const centerSlot = plot ? (
    <div className="flex items-center gap-0.5 rounded-full p-0.5" style={{ backgroundColor: "var(--bg-subtle)" }}>
      {topTabs.map((t) => {
        const Icon = t.icon;
        const active = artifactOpen && artifactTab === t.id;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => openArtifact(t.id)}
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium transition"
            style={
              active
                ? { backgroundColor: "var(--bg-elevated)", color: "var(--text-primary)" }
                : { color: "var(--text-secondary)" }
            }
          >
            <Icon className="h-3 w-3" />
            <span>{t.label}</span>
          </button>
        );
      })}
    </div>
  ) : null;

  const artifactContent = plot ? (
    <ArtifactPanel
      activeTab={artifactTab}
      onTabChange={setArtifactTab}
      onClose={() => setArtifactOpen(false)}
    >
      {artifactTab === "map" && (
        <ArtifactMapTab
          plot={plot}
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

      {artifactTab === "soil" && (
        <ArtifactSoilTab
          plotId={plot.id}
          snapshot={snapshot}
          calibrations={calibrations}
          photoPath={soilPhoto?.storage_path ?? null}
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
        />
      )}

      {artifactTab === "plan" && (
        <ArtifactPlanTab
          plan={plan}
          busy={workingData}
          onGeneratePlan={async (season) => {
            setWorkingData(true);
            try {
              await fetchPlan(season);
            } finally {
              setWorkingData(false);
            }
          }}
          onAskWhy={(q) => {
            void askText(q);
            if (!window.matchMedia("(min-width: 1024px)").matches) {
              setArtifactOpen(false);
            }
          }}
        />
      )}

      {artifactTab === "watch" && (
        <ArtifactWatchTab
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
            if (!window.matchMedia("(min-width: 1024px)").matches) {
              setArtifactOpen(false);
            }
          }}
        />
      )}

      {artifactTab === "harvest" && (
        <ArtifactHarvestTab
          plot={plot}
          harvests={harvests}
          harvestSummary={harvestSummary}
          seasonComparison={seasonComparison}
          onOpenHarvestModal={() => setHarvestModalOpen(true)}
        />
      )}
    </ArtifactPanel>
  ) : null;

  return (
    <WorkspaceShell
      title={plot?.name || "Loading..."}
      subtitle={
        plot
          ? `${plot.area_ha} ${dict.home.areaUnit}${plot.last_crop ? ` · ${plot.last_crop}` : ""}`
          : undefined
      }
      centerSlot={centerSlot}
      artifactPanel={artifactContent}
      artifactOpen={artifactOpen}
      onToggleArtifact={() => setArtifactOpen((v) => !v)}
      showArtifactToggle={Boolean(plot)}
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
        <div
          className="flex flex-1 items-center justify-center gap-2 text-[14px]"
          style={{ color: "var(--text-muted)" }}
        >
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>{dict.app.loading}</span>
        </div>
      ) : !plot ? (
        <div
          className="flex flex-1 items-center justify-center p-6 text-[14px]"
          style={{ color: "var(--text-muted)" }}
        >
          Plot not found.
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Serene scrolling conversation stage */}
          <div
            data-testid="explain-messages"
            className="flex-1 overflow-y-auto px-4 sm:px-6 pt-4 pb-6"
          >
            <div
              className={`mx-auto w-full max-w-[740px] ${
                messages.length === 0 ? "flex min-h-full flex-col justify-center gap-6" : "space-y-6"
              }`}
            >
              {toast && (
                <div
                  className="fixed top-16 left-1/2 -translate-x-1/2 z-50 rounded-full px-4 py-1.5 text-[12px] font-medium shadow-lg"
                  style={{ backgroundColor: "var(--text-primary)", color: "var(--bg-canvas)" }}
                >
                  {toast}
                </div>
              )}

              {/* Warm editorial welcome when thread is empty */}
              {messages.length === 0 && (
                <div className="text-center space-y-2 animate-fade-up">
                  <div className="inline-flex items-center justify-center gap-2">
                    <Sprout className="h-5 w-5" style={{ color: "var(--accent)" }} />
                    <h2
                      className="font-display text-[28px] sm:text-[34px] font-normal tracking-tight"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {plot.name}
                    </h2>
                  </div>
                  <p
                    className="mx-auto max-w-md text-[13.5px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {plot.area_ha} {dict.home.areaUnit}
                    {plot.farmer_name ? ` · ${plot.farmer_name}` : ""}
                    {plot.last_crop ? ` · last crop ${plot.last_crop}` : ""}
                  </p>
                </div>
              )}

              {/* Compact, quiet inline artifact cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <InlineArtifactCard
                  kind="soil"
                  testId="inline-artifact-soil"
                  title="Soil Snapshot"
                  subtitle={
                    snapshot
                      ? [
                          snapshot.properties.ph ? `pH ${snapshot.properties.ph.value}` : null,
                          snapshot.properties.texture
                            ? String(snapshot.properties.texture.value)
                            : null,
                          snapshot.properties.organic_carbon
                            ? `OC ${snapshot.properties.organic_carbon.value}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")
                      : "Loading soil..."
                  }
                  badge={
                    snapshot?.properties.ph?.confidence
                      ? `${snapshot.properties.ph.confidence}`
                      : undefined
                  }
                  badgeTone={snapshot?.properties.ph?.confidence === "high" ? "ok" : "neutral"}
                  onOpen={() => openArtifact("soil")}
                />

                <InlineArtifactCard
                  kind="plan"
                  testId="inline-artifact-plan"
                  title={plan ? `${plan.season} ${plan.year} Plan` : "Season Plan"}
                  subtitle={
                    plan
                      ? `${plan.crop}${
                          plan.yield_estimate
                            ? ` · ${plan.yield_estimate.yield_range_q[0]}–${plan.yield_estimate.yield_range_q[1]} q`
                            : ""
                        }`
                      : "Building plan..."
                  }
                  badge={plan ? (plan.validated ? "Validated" : "SAMPLE") : undefined}
                  badgeTone={plan?.validated ? "ok" : "warn"}
                  onOpen={() => openArtifact("plan")}
                />

                {latestWatchAlert && (
                  <InlineArtifactCard
                    kind="watch"
                    testId="focused-alert-banner"
                    title={latestWatchAlert.title}
                    subtitle={latestWatchAlert.message}
                    badge="Alert"
                    badgeTone="warn"
                    onOpen={() => openArtifact("watch")}
                    secondaryAction={{
                      label: "Why?",
                      onClick: () => void askText(dict.watch.whyAlert, latestWatchAlert.id),
                    }}
                  />
                )}

                {harvestSummary && harvestSummary.record_count > 0 && (
                  <InlineArtifactCard
                    kind="harvest"
                    testId="inline-artifact-harvest"
                    title="Harvest History"
                    subtitle={`${harvestSummary.record_count} season(s) · ${harvestSummary.averages.avg_yield_q_per_ha ?? "—"} q/ha`}
                    meta={`Net ${harvestSummary.totals.total_net_etb.toLocaleString()} ETB`}
                    onOpen={() => openArtifact("harvest")}
                  />
                )}
              </div>

              {/* Conversation turns */}
              {messages.length > 0 && (
                <div className="space-y-7 pt-2">
                  {messages.map((m) => (
                    <MessageBubble key={m.id} message={m} plotId={plot.id} screen="explain" />
                  ))}
                </div>
              )}

              {sending && (
                <div
                  className="flex items-center gap-2.5 text-[13px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-full"
                    style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
                  >
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  </span>
                  <span>Thinking with your plot data...</span>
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
          </div>

          {/* Plush docked pill composer */}
          <Composer
            placeholder={`Reply about ${plot.name}...`}
            busy={sending}
            showActionMenu
            quickChips={quickChips}
            onSendText={(t) => askText(t)}
            onSendVoice={askVoice}
            onAction={handleAction}
          />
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
            openArtifact("harvest");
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
            openArtifact("watch");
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
