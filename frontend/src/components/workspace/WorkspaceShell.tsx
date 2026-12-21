"use client";

import { useEffect, useState } from "react";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";

interface WorkspaceShellProps {
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  artifactPanel?: React.ReactNode;
  artifactOpen?: boolean;
  onToggleArtifact?: () => void;
  showArtifactToggle?: boolean;
  centerSlot?: React.ReactNode;
  rightSlot?: React.ReactNode;
  plotsVersion?: number;
  scrollableMain?: boolean;
}

export function WorkspaceShell({
  title,
  subtitle,
  children,
  artifactPanel,
  artifactOpen = false,
  onToggleArtifact,
  showArtifactToggle = false,
  centerSlot,
  rightSlot,
  plotsVersion = 0,
  scrollableMain = true,
}: WorkspaceShellProps) {
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    setDesktopSidebarOpen(mq.matches);
  }, []);

  const handleToggleSidebar = () => {
    if (window.matchMedia("(min-width: 1024px)").matches) {
      setDesktopSidebarOpen((v) => !v);
    } else {
      setMobileSidebarOpen((v) => !v);
    }
  };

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
          artifactOpen={artifactOpen}
          onToggleArtifact={onToggleArtifact}
          showArtifactToggle={showArtifactToggle}
          centerSlot={centerSlot}
          rightSlot={rightSlot}
        />

        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          <main
            className={`flex min-w-0 flex-1 flex-col h-full ${
              scrollableMain ? "overflow-y-auto" : "overflow-hidden"
            }`}
          >
            {children}
          </main>

          {/* Claude-style on-demand right Artifact pane (slides in cleanly) */}
          {artifactPanel && artifactOpen && (
            <aside
              className="hidden lg:flex h-full w-[420px] xl:w-[460px] shrink-0 flex-col border-l border-[var(--border-subtle)] animate-slide-in-right"
              style={{
                backgroundColor: "var(--bg-elevated)",
                boxShadow: "var(--panel-shadow)",
              }}
            >
              {artifactPanel}
            </aside>
          )}
        </div>
      </div>

      {/* Mobile slide-up Artifact sheet */}
      {artifactPanel && artifactOpen && (
        <div className="fixed inset-0 z-40 flex flex-col justify-end lg:hidden">
          <button
            type="button"
            aria-label="Close artifact sheet"
            onClick={onToggleArtifact}
            className="fixed inset-0 bg-black/35 backdrop-blur-[1px]"
          />
          <div
            className="relative z-10 flex h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl shadow-2xl animate-slide-up-sheet"
            style={{ backgroundColor: "var(--bg-elevated)" }}
          >
            <div className="flex justify-center pt-2 pb-1">
              <div className="h-1 w-10 rounded-full bg-[var(--border-strong)]" />
            </div>
            <div className="min-h-0 flex-1 flex flex-col">{artifactPanel}</div>
          </div>
        </div>
      )}
    </div>
  );
}
