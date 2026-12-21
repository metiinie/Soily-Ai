"use client";

import { CloudRain, FlaskConical, MapPin, Sprout, Wheat, X } from "lucide-react";
import type { ArtifactTabId } from "@/components/chat/InlineArtifactCard";

interface ArtifactPanelProps {
  activeTab: ArtifactTabId;
  onTabChange: (tab: ArtifactTabId) => void;
  onClose: () => void;
  children: React.ReactNode;
}

const TABS: Array<{ id: ArtifactTabId; label: string; icon: typeof MapPin }> = [
  { id: "map", label: "Plot", icon: MapPin },
  { id: "soil", label: "Soil", icon: FlaskConical },
  { id: "plan", label: "Plan", icon: Sprout },
  { id: "watch", label: "Watch", icon: CloudRain },
  { id: "harvest", label: "Harvest", icon: Wheat },
];

export function ArtifactPanel({
  activeTab,
  onTabChange,
  onClose,
  children,
}: ArtifactPanelProps) {
  return (
    <div
      className="flex h-full w-full flex-col"
      style={{ backgroundColor: "var(--bg-elevated)", color: "var(--text-primary)" }}
    >
      <div className="flex h-[54px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3">
        <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto no-scrollbar">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                data-testid={`artifact-tab-${t.id}`}
                onClick={() => onTabChange(t.id)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition"
                style={
                  active
                    ? { backgroundColor: "var(--bg-active)", color: "var(--text-primary)" }
                    : { color: "var(--text-secondary)" }
                }
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close panel"
          className="btn-ghost flex h-8 w-8 shrink-0 items-center justify-center"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
    </div>
  );
}
