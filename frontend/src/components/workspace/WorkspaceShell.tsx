"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";

const AI_WIDTH_KEY = "soily_ai_drawer_width_pct_v1";
const DEFAULT_AI_PCT = 36;
const MIN_AI_PCT = 28;
const MAX_AI_PCT = 54;

interface WorkspaceShellProps {
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  aiDrawer?: React.ReactNode;
  aiOpen?: boolean;
  onToggleAi?: () => void;
  showAiToggle?: boolean;
  allowAiSplitResize?: boolean;
  rightSlot?: React.ReactNode;
  plotsVersion?: number;
  scrollableMain?: boolean;
}

export function WorkspaceShell({
  title,
  subtitle,
  children,
  aiDrawer,
  aiOpen = false,
  onToggleAi,
  showAiToggle = false,
  allowAiSplitResize = false,
  rightSlot,
  plotsVersion = 0,
  scrollableMain = true,
}: WorkspaceShellProps) {
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);

  const [aiWidthPct, setAiWidthPct] = useState(DEFAULT_AI_PCT);
  const [dragging, setDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widthRef = useRef(DEFAULT_AI_PCT);
  widthRef.current = aiWidthPct;

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => {
      setIsDesktop(mq.matches);
      setDesktopSidebarOpen(mq.matches);
    };
    update();
    mq.addEventListener("change", update);

    try {
      const saved = Number(localStorage.getItem(AI_WIDTH_KEY));
      if (Number.isFinite(saved) && saved >= MIN_AI_PCT && saved <= MAX_AI_PCT) {
        setAiWidthPct(saved);
      }
    } catch {}
    return () => mq.removeEventListener("change", update);
  }, []);

  const handleToggleSidebar = () => {
    if (window.matchMedia("(min-width: 1024px)").matches) {
      setDesktopSidebarOpen((v) => !v);
    } else {
      setMobileSidebarOpen((v) => !v);
    }
  };

  const startResize = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(true);
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const onMove = (ev: PointerEvent) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rawPct = ((rect.right - ev.clientX) / rect.width) * 100;
      const clamped = Math.max(MIN_AI_PCT, Math.min(MAX_AI_PCT, rawPct));
      setAiWidthPct(Math.round(clamped * 10) / 10);
    };

    const onUp = () => {
      setDragging(false);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      try {
        localStorage.setItem(AI_WIDTH_KEY, String(widthRef.current));
      } catch {}
      window.dispatchEvent(new Event("resize"));
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }, []);

  return (
    <div
      className="flex h-[100dvh] w-full overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <Sidebar
        open={mobileSidebarOpen || desktopSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onCollapseDesktop={() => setDesktopSidebarOpen(false)}
        plotsVersion={plotsVersion}
      />

      <div className="flex min-w-0 flex-1 flex-col h-full">
        <TopBar
          title={title}
          subtitle={subtitle}
          sidebarOpen={desktopSidebarOpen}
          onToggleSidebar={handleToggleSidebar}
          aiOpen={aiOpen}
          onToggleAi={onToggleAi}
          showAiToggle={showAiToggle}
          rightSlot={rightSlot}
        />

        <div ref={containerRef} className="relative flex min-h-0 flex-1 overflow-hidden">
          {/* Primary Stage: Full Plot Data & Action Workspace */}
          <main
            className={`flex min-w-0 flex-1 flex-col h-full ${
              scrollableMain ? "overflow-y-auto" : "overflow-hidden"
            }`}
          >
            {children}
          </main>

          {/* Desktop On-Demand "Ask Soilly" AI Assistant Drawer (resizable for Agents, clean slide-in for Farmers) */}
          {isDesktop && aiDrawer && aiOpen && (
            <>
              {allowAiSplitResize && (
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Resize Ask Soilly panel"
                  tabIndex={0}
                  onPointerDown={startResize}
                  onDoubleClick={() => setAiWidthPct(DEFAULT_AI_PCT)}
                  className="group hidden lg:flex w-3 shrink-0 cursor-col-resize touch-none items-center justify-center select-none"
                >
                  <div
                    className="h-full w-px"
                    style={{ backgroundColor: dragging ? "var(--accent)" : "var(--border-subtle)" }}
                  />
                  <div
                    className="absolute h-12 w-1.5 rounded-full transition-all group-hover:h-16"
                    style={{ backgroundColor: dragging ? "var(--accent)" : "var(--border-strong)" }}
                  />
                </div>
              )}

              <aside
                data-testid="ai-desktop-drawer"
                className={`hidden lg:flex h-full shrink-0 flex-col border-l border-[var(--border-subtle)] animate-slide-in-right ${
                  dragging ? "transition-none" : "transition-[width] duration-150"
                }`}
                style={{
                  width: allowAiSplitResize ? `${aiWidthPct}%` : "420px",
                  backgroundColor: "var(--bg-canvas)",
                  boxShadow: "var(--panel-shadow)",
                }}
              >
                {aiDrawer}
              </aside>
            </>
          )}
        </div>
      </div>

      {/* Mobile "Ask Soilly" Voice & Text Sheet */}
      {!isDesktop && aiDrawer && aiOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end lg:hidden">
          <button
            type="button"
            aria-label="Close Ask Soilly"
            onClick={onToggleAi}
            className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
          />
          <div
            data-testid="ai-mobile-sheet"
            className="relative z-10 flex h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl shadow-2xl animate-slide-up-sheet"
            style={{ backgroundColor: "var(--bg-canvas)" }}
          >
            <div className="flex justify-center pt-2.5 pb-1">
              <div className="h-1.5 w-12 rounded-full bg-[var(--border-strong)]" />
            </div>
            <div className="min-h-0 flex-1 flex flex-col">{aiDrawer}</div>
          </div>
        </div>
      )}
    </div>
  );
}
