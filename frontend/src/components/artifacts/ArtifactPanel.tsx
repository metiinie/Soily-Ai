"use client";

import { CloudRain, FlaskConical, MapPin, Sprout, Wheat } from "lucide-react";
import { useApp } from "@/components/AppContext";

export type ArtifactTabId = "map" | "soil" | "plan" | "watch" | "harvest";

interface ArtifactPanelProps {
  activeTab: ArtifactTabId;
  onTabChange: (tab: ArtifactTabId) => void;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
}

export function ArtifactPanel({
  activeTab,
  onTabChange,
  rightSlot,
  children,
}: ArtifactPanelProps) {
  const { dict } = useApp();

  const tabs: Array<{ id: ArtifactTabId; label: string; icon: typeof Sprout }> = [
    { id: "plan", label: dict.plan.title, icon: Sprout },
    { id: "soil", label: dict.snapshot.title, icon: FlaskConical },
    { id: "watch", label: dict.watch.alertsTitle.split(" ")[0] || "Watch", icon: CloudRain },
    { id: "harvest", label: dict.home.harvestShort, icon: Wheat },
    { id: "map", label: "Plot & Map", icon: MapPin },
  ];

  return (
    <div
      className="flex h-full w-full flex-col"
      style={{ backgroundColor: "var(--bg-canvas)", color: "var(--text-primary)" }}
    >
      {/* Single clean horizontal navigation bar (no duplicate tabs!) */}
      <div
        className="flex min-h-[54px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 sm:px-6"
        style={{ backgroundColor: "var(--bg-elevated)" }}
      >
        <div className="flex min-w-0 items-center gap-1 overflow-x-auto no-scrollbar py-1.5">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                data-testid={`artifact-tab-${t.id}`}
                onClick={() => onTabChange(t.id)}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-xl px-3.5 text-[13.5px] font-medium transition"
                style={
                  active
                    ? { backgroundColor: "var(--accent-soft)", color: "var(--accent)", fontWeight: 600 }
                    : { color: "var(--text-secondary)" }
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">{t.label}</span>
              </button>
            );
          })}
        </div>

        {rightSlot && <div className="hidden sm:flex shrink-0 items-center gap-2">{rightSlot}</div>}
      </div>

      {/* Spacious, container-responsive primary stage */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-7 py-6 pb-24 [container-type:inline-size]">
        <div className="mx-auto w-full max-w-5xl">{children}</div>
      </div>
    </div>
  );
}
