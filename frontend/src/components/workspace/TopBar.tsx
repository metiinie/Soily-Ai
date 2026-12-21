"use client";

import { ChevronDown, Menu, PanelLeftOpen, PanelRight } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { OfflineSyncPill } from "./OfflineSyncPill";

interface TopBarProps {
  title?: string;
  subtitle?: string;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  artifactOpen?: boolean;
  onToggleArtifact?: () => void;
  showArtifactToggle?: boolean;
  centerSlot?: React.ReactNode;
  rightSlot?: React.ReactNode;
}

export function TopBar({
  title,
  subtitle,
  sidebarOpen,
  onToggleSidebar,
  artifactOpen = false,
  onToggleArtifact,
  showArtifactToggle = false,
  centerSlot,
  rightSlot,
}: TopBarProps) {
  const { config } = useApp();

  return (
    <header
      className="flex h-[54px] shrink-0 items-center justify-between gap-2 px-3 sm:px-4"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Left: minimal sidebar trigger + quiet title */}
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Toggle sidebar"
          data-testid="sidebar-toggle-btn"
          className="btn-ghost flex h-9 w-9 shrink-0 items-center justify-center"
        >
          <Menu className="h-4.5 w-4.5 lg:hidden" />
          <PanelLeftOpen
            className={`hidden h-4.5 w-4.5 ${sidebarOpen ? "lg:hidden" : "lg:block"}`}
          />
        </button>

        {title && (
          <button
            type="button"
            onClick={showArtifactToggle ? onToggleArtifact : undefined}
            className={`flex min-w-0 items-center gap-1 rounded-lg px-2 py-1 text-left transition ${
              showArtifactToggle ? "hover:bg-[var(--bg-hover)]" : ""
            }`}
          >
            <span className="truncate text-[14.5px] font-medium text-[var(--text-primary)]">
              {title}
            </span>
            {subtitle && (
              <span className="hidden md:inline truncate text-[12px] text-[var(--text-muted)] ml-1">
                {subtitle}
              </span>
            )}
            {showArtifactToggle && (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
            )}
          </button>
        )}
      </div>

      {/* Optional centered chip strip */}
      {centerSlot && (
        <div className="hidden xl:flex items-center gap-1">{centerSlot}</div>
      )}

      {/* Right: whisper-quiet status + artifact drawer toggle */}
      <div className="flex shrink-0 items-center gap-1.5">
        <OfflineSyncPill compact />

        {!config.rulesValidated && (
          <span
            data-testid="demo-guidance-banner"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
            style={{ backgroundColor: "var(--warn-soft)", color: "var(--warn)" }}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--warn)]" />
            <span>Demo</span>
          </span>
        )}

        {rightSlot}

        {showArtifactToggle && onToggleArtifact && (
          <button
            type="button"
            onClick={onToggleArtifact}
            data-testid="artifact-toggle-btn"
            aria-label={artifactOpen ? "Hide plot artifacts" : "Open plot artifacts"}
            className={`inline-flex h-8.5 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium transition ${
              artifactOpen
                ? "bg-[var(--bg-active)] text-[var(--text-primary)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            }`}
          >
            <PanelRight className="h-4 w-4" />
            <span className="hidden sm:inline">Details</span>
          </button>
        )}
      </div>
    </header>
  );
}
