"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Building2,
  FileCheck2,
  Gauge,
  LogOut,
  Moon,
  PanelLeftClose,
  Plus,
  Search,
  ShieldCheck,
  Sprout,
  Sun,
  Wallet,
  X,
} from "lucide-react";
import { useApp } from "@/components/AppContext";
import type { Plot } from "@/lib/types";

interface SidebarProps {
  open: boolean;
  onCloseMobile: () => void;
  onCollapseDesktop: () => void;
  plotsVersion?: number;
}

export function Sidebar({
  open,
  onCloseMobile,
  onCollapseDesktop,
  plotsVersion = 0,
}: SidebarProps) {
  const { user, setUser, theme, toggleTheme, dict, config } = useApp();
  const pathname = usePathname();
  const router = useRouter();

  const [plots, setPlots] = useState<Plot[]>([]);
  const [query, setQuery] = useState("");
  const [needsVisitOnly, setNeedsVisitOnly] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);

  const isAgent = user?.role === "agent";

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!user || user.role === "partner") return;
    fetch("/api/plots", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { plots?: Plot[] } | null) => {
        if (data?.plots) setPlots(data.plots);
      })
      .catch(() => {});
  }, [user, pathname, plotsVersion]);

  useEffect(() => {
    const refresh = () => {
      if (!user || user.role === "partner") return;
      fetch("/api/plots", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { plots?: Plot[] } | null) => {
          if (data?.plots) setPlots(data.plots);
        })
        .catch(() => {});
    };
    window.addEventListener("soily-drafts-changed", refresh);
    window.addEventListener("soily-plots-changed", refresh);
    return () => {
      window.removeEventListener("soily-drafts-changed", refresh);
      window.removeEventListener("soily-plots-changed", refresh);
    };
  }, [user]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return plots.filter((p) => {
      if (needsVisitOnly && !p.needs_visit) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.farmer_name || "").toLowerCase().includes(q) ||
        (p.village_or_woreda || "").toLowerCase().includes(q) ||
        (p.last_crop || "").toLowerCase().includes(q)
      );
    });
  }, [plots, query, needsVisitOnly]);

  const needsVisitCount = useMemo(() => plots.filter((p) => p.needs_visit).length, [plots]);

  const initials = (user?.full_name || user?.email || "S")
    .split(/\s+|@/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join("");

  const handleSignOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.push("/login");
  };

  // Farmers see only what serves them directly; Agents/Coop Admins see full operations & governance tools.
  const roleNavItems = isAgent
    ? [
        { href: "/orgs", label: dict.orgs.title, icon: Building2, testId: "sidebar-orgs-link" },
        { href: "/consent", label: dict.sharing.consentCenterTitle, icon: FileCheck2, testId: "sidebar-consent-link" },
        { href: "/learning", label: dict.learning.title, icon: Activity, testId: "sidebar-learning-link" },
        { href: "/ops", label: dict.ops.title, icon: Gauge, testId: "sidebar-ops-link" },
        { href: "/admin/spend", label: dict.channels.adminSpendTitle, icon: Wallet, testId: "sidebar-spend-link" },
        { href: "/privacy", label: dict.app.privacyLink, icon: ShieldCheck, testId: "sidebar-privacy-link" },
      ]
    : [
        { href: "/consent", label: dict.sharing.consentCenterTitle, icon: FileCheck2, testId: "sidebar-consent-link" },
        { href: "/privacy", label: dict.app.privacyLink, icon: ShieldCheck, testId: "sidebar-privacy-link" },
      ];

  const isPlotActive = (plotId: string, idx: number) =>
    pathname === `/plots/${plotId}` || (pathname === "/" && idx === 0 && !needsVisitOnly && !query);

  const content = (isMobile: boolean) => (
    <div
      className="flex h-full w-full flex-col select-none"
      style={{ backgroundColor: "var(--bg-sidebar)", color: "var(--text-primary)" }}
    >
      {/* Brand + close/collapse */}
      <div className="flex h-[56px] shrink-0 items-center justify-between px-3.5 border-b border-[var(--border-subtle)]">
        <Link
          href="/"
          onClick={isMobile ? onCloseMobile : undefined}
          className="flex items-center gap-2.5 rounded-lg py-1"
        >
          <span
            className="flex h-8 w-8 items-center justify-center rounded-xl"
            style={{ backgroundColor: "var(--accent)", color: "var(--accent-fg)" }}
          >
            <Sprout className="h-4.5 w-4.5" />
          </span>
          <div className="leading-tight">
            <span className="font-display text-[19px] font-medium tracking-tight block leading-none">
              {dict.app.name}
            </span>
            {config.zeroKeyMode && (
              <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                {dict.app.zeroKeyMode}
              </span>
            )}
          </div>
        </Link>

        {isMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close menu"
            className="btn-ghost flex h-9 w-9 items-center justify-center"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onCollapseDesktop}
            aria-label="Collapse sidebar"
            className="btn-ghost flex h-8 w-8 items-center justify-center"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Primary CTA + Search & Filter */}
      <div className="px-3 pt-3 pb-2 space-y-2.5 shrink-0">
        <Link
          href="/plots/new"
          onClick={isMobile ? onCloseMobile : undefined}
          data-testid="register-plot-cta"
          className="btn-primary flex min-h-[42px] w-full items-center justify-center gap-2 px-3 text-[13.5px]"
        >
          <Plus className="h-4 w-4" strokeWidth={2.25} />
          <span>{dict.home.registerPlot}</span>
        </Link>

        {(isAgent || plots.length > 3) && (
          <div className="space-y-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5"
                style={{ color: "var(--text-muted)" }}
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={dict.home.searchPlaceholder}
                data-testid="plot-search-input"
                className="input-minimal h-9 w-full pl-8.5 pr-3 text-[12.5px]"
              />
            </div>

            {isAgent && (
              <div className="grid grid-cols-2 gap-1 rounded-xl p-0.5 text-[11.5px]" style={{ backgroundColor: "var(--bg-subtle)" }}>
                <button
                  type="button"
                  onClick={() => setNeedsVisitOnly(false)}
                  className="rounded-lg py-1.5 font-medium transition"
                  style={
                    !needsVisitOnly
                      ? { backgroundColor: "var(--bg-elevated)", color: "var(--text-primary)" }
                      : { color: "var(--text-secondary)" }
                  }
                >
                  {dict.home.filterAll} ({plots.length})
                </button>
                <button
                  type="button"
                  onClick={() => setNeedsVisitOnly(true)}
                  data-testid="filter-needs-visit-btn"
                  className="rounded-lg py-1.5 font-medium transition"
                  style={
                    needsVisitOnly
                      ? { backgroundColor: "var(--warn)", color: "#ffffff" }
                      : { color: "var(--text-secondary)" }
                  }
                >
                  {dict.home.filterNeedsVisit} ({needsVisitCount})
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Plot List (shows Farmer/Village/Crop context for DAs, clean Area/Crop for Farmers) */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-4 pt-1 space-y-4">
        <div className="space-y-1">
          <p
            className="px-2 pb-0.5 text-[11px] font-semibold uppercase tracking-wider"
            style={{ color: "var(--text-muted)" }}
          >
            {isAgent ? dict.home.greetingAgent : dict.home.greetingFarmer}
          </p>

          {filtered.length === 0 ? (
            <p className="px-2 py-3 text-[12.5px]" style={{ color: "var(--text-muted)" }}>
              {dict.home.emptyTitle}
            </p>
          ) : (
            filtered.map((p, idx) => {
              const active = isPlotActive(p.id, idx);
              return (
                <Link
                  key={p.id}
                  href={`/plots/${p.id}`}
                  onClick={isMobile ? onCloseMobile : undefined}
                  data-testid={`plot-card-${p.id}`}
                  className="flex items-start justify-between gap-2 rounded-xl px-2.5 py-2 transition"
                  style={
                    active
                      ? { backgroundColor: "var(--bg-elevated)", boxShadow: "0 1px 3px rgba(0,0,0,0.06)" }
                      : undefined
                  }
                >
                  <div className="min-w-0 flex-1 leading-snug">
                    <div className="flex items-center gap-1.5">
                      {p.needs_visit && (
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: "var(--warn)" }}
                          title={dict.home.needsVisitBadge}
                        />
                      )}
                      <span
                        className={`truncate text-[13.5px] ${active ? "font-semibold" : "font-medium"}`}
                        style={{ color: "var(--text-primary)" }}
                      >
                        {p.name}
                      </span>
                    </div>
                    <p
                      className="truncate text-[11.5px] tabular-nums mt-0.5"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {isAgent && p.farmer_name ? `${p.farmer_name} · ` : ""}
                      {p.area_ha} {dict.home.areaUnit}
                      {p.last_crop ? ` · ${p.last_crop}` : ""}
                    </p>
                  </div>
                </Link>
              );
            })
          )}
        </div>

        {/* Always-visible Role Navigation (no hidden popover!) */}
        <div className="border-t border-[var(--border-subtle)] pt-3 space-y-1">
          <p
            className="px-2 pb-0.5 text-[11px] font-semibold uppercase tracking-wider"
            style={{ color: "var(--text-muted)" }}
          >
            {isAgent ? dict.roleUi.agentToolsLabel : dict.roleUi.farmerToolsLabel}
          </p>
          {roleNavItems.map((item) => {
            const Icon = item.icon;
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={isMobile ? onCloseMobile : undefined}
                data-testid={item.testId}
                className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] transition"
                style={
                  active
                    ? { backgroundColor: "var(--accent-soft)", color: "var(--accent)", fontWeight: 600 }
                    : { color: "var(--text-secondary)" }
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Clean Footer: User + Theme + Sign Out */}
      {user && (
        <div className="shrink-0 border-t border-[var(--border-subtle)] p-2.5 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold"
              style={{ backgroundColor: "var(--accent)", color: "var(--accent-fg)" }}
            >
              {initials}
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[12.5px] font-medium" style={{ color: "var(--text-primary)" }}>
                {user.full_name || user.email}
              </p>
              <p className="truncate text-[11px] capitalize" style={{ color: "var(--text-muted)" }}>
                {user.role === "agent" ? dict.auth.roleAgent : dict.auth.roleFarmer}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              data-testid="theme-toggle-btn"
              className="btn-ghost flex h-8 w-8 items-center justify-center"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              title={dict.app.signOut}
              aria-label={dict.app.signOut}
              className="btn-ghost flex h-8 w-8 items-center justify-center"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );

  if (isDesktop) {
    return (
      <aside
        className={`hidden lg:flex h-full shrink-0 border-r border-[var(--border-subtle)] transition-[width] duration-200 overflow-hidden ${
          open ? "w-[268px]" : "w-0 border-r-0"
        }`}
      >
        <div className="w-[268px] h-full">{content(false)}</div>
      </aside>
    );
  }

  return open ? (
    <div className="fixed inset-0 z-50 flex lg:hidden">
      <button
        type="button"
        aria-label="Close menu overlay"
        onClick={onCloseMobile}
        className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
      />
      <aside className="relative z-10 h-full w-[285px] max-w-[86vw] shadow-2xl">
        {content(true)}
      </aside>
    </div>
  ) : null;
}
