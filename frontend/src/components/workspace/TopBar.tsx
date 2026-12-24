"use client";

import { Menu, MessageSquare, PanelLeftOpen } from "lucide-react";
import { isMachineTranslated, SUPPORTED_LANGUAGES } from "@/i18n";
import { useApp } from "@/components/AppContext";
import type { Language } from "@/lib/types";
import { OfflineSyncPill } from "./OfflineSyncPill";

interface TopBarProps {
  title?: string;
  subtitle?: string;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  aiOpen?: boolean;
  onToggleAi?: () => void;
  showAiToggle?: boolean;
  rightSlot?: React.ReactNode;
}

export function TopBar({
  title,
  subtitle,
  sidebarOpen,
  onToggleSidebar,
  aiOpen = false,
  onToggleAi,
  showAiToggle = false,
  rightSlot,
}: TopBarProps) {
  const { config, dict, language, setLanguage } = useApp();

  return (
    <header
      className="flex h-[56px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 sm:px-5"
      style={{ backgroundColor: "var(--bg-elevated)" }}
    >
      {/* Left: Menu / Sidebar toggle + Plot Title */}
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Toggle menu"
          data-testid="sidebar-toggle-btn"
          className="btn-ghost flex h-10 w-10 shrink-0 items-center justify-center"
        >
          <Menu className="h-5 w-5 lg:hidden" />
          <PanelLeftOpen
            className={`hidden h-4.5 w-4.5 ${sidebarOpen ? "lg:hidden" : "lg:block"}`}
          />
        </button>

        {title && (
          <div className="min-w-0 leading-tight">
            <h1
              className="truncate text-[15.5px] font-semibold"
              style={{ color: "var(--text-primary)" }}
            >
              {title}
            </h1>
            {subtitle && (
              <p className="truncate text-[12px]" style={{ color: "var(--text-muted)" }}>
                {subtitle}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Right: 1-tap Language Switcher (EN/AM/OM) + Demo notice + Offline sync + Ask AI */}
      <div className="flex shrink-0 items-center gap-2">
        <OfflineSyncPill compact />

        {!config.rulesValidated && (
          <span
            data-testid="demo-guidance-banner"
            title={dict.app.demoBanner}
            aria-label={dict.app.demoBanner}
            className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10.5px] sm:text-[11px] font-medium whitespace-nowrap"
            style={{ backgroundColor: "var(--warn-soft)", color: "var(--warn)" }}
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--warn)]" />
            <span className="sm:hidden">Demo</span>
            <span className="hidden sm:inline">Demo · not validated</span>
          </span>
        )}

        {isMachineTranslated(language) && (
          <span
            data-testid="translation-review-badge"
            title="NEEDS NATIVE REVIEW"
            aria-label="NEEDS NATIVE REVIEW"
            className="inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium whitespace-nowrap"
            style={{ backgroundColor: "var(--warn-soft)", color: "var(--warn)" }}
          >
            <span className="sm:hidden">Review</span>
            <span className="hidden sm:inline">NEEDS NATIVE REVIEW</span>
          </span>
        )}

        {/* Always 1-tap reachable EN / አማ / OM switcher */}
        <div
          className="flex items-center gap-0.5 rounded-xl p-0.5"
          style={{ backgroundColor: "var(--bg-subtle)" }}
          role="group"
          aria-label="Language"
        >
          {SUPPORTED_LANGUAGES.map((opt) => (
            <button
              key={opt.code}
              type="button"
              onClick={() => setLanguage(opt.code as Language)}
              data-testid={`lang-${opt.code}`}
              title={opt.nativeName}
              className="min-h-[30px] rounded-lg px-2 text-[11.5px] font-semibold transition"
              style={
                language === opt.code
                  ? { backgroundColor: "var(--bg-elevated)", color: "var(--text-primary)" }
                  : { color: "var(--text-secondary)" }
              }
            >
              {opt.label}
            </button>
          ))}
        </div>

        {rightSlot}

        {showAiToggle && onToggleAi && (
          <button
            type="button"
            onClick={onToggleAi}
            data-testid="ai-drawer-toggle-btn"
            className="hidden lg:inline-flex min-h-[38px] items-center gap-2 rounded-full px-4 text-[13px] font-semibold transition"
            style={
              aiOpen
                ? { backgroundColor: "var(--accent)", color: "var(--accent-fg)" }
                : { backgroundColor: "var(--accent-soft)", color: "var(--accent)" }
            }
          >
            <MessageSquare className="h-4 w-4" />
            <span>{dict.roleUi.askAiBtn}</span>
          </button>
        )}
      </div>
    </header>
  );
}
