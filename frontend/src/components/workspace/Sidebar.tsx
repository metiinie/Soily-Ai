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
  MoreHorizontal,
  PanelLeftClose,
  Plus,
  Search,
  ShieldCheck,
  Sprout,
  Sun,
  Wallet,
  X,
} from "lucide-react";
import { isMachineTranslated, SUPPORTED_LANGUAGES } from "@/i18n";
import { useApp } from "@/components/AppContext";
import type { Language, Plot } from "@/lib/types";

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
  const { user, setUser, language, setLanguage, theme, toggleTheme, dict } = useApp();
  const pathname = usePathname();
  const router = useRouter();

  const [plots, setPlots] = useState<Plot[]>([]);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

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
      if (!user || user.role === "partner" || !navigator.onLine) return;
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
    if (!q) return plots;
    return plots.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.farmer_name || "").toLowerCase().includes(q) ||
        (p.village_or_woreda || "").toLowerCase().includes(q) ||
        (p.last_crop || "").toLowerCase().includes(q)
    );
  }, [plots, query]);

  const needsVisit = filtered.filter((p) => p.needs_visit);
  const recent = filtered.filter((p) => !p.needs_visit);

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

  const tools = [
    { href: "/orgs", label: dict.orgs.title, icon: Building2 },
    { href: "/learning", label: dict.learning.title, icon: Activity },
    { href: "/consent", label: dict.sharing.consentCenterTitle, icon: FileCheck2 },
    { href: "/ops", label: "Operations", icon: Gauge },
    { href: "/admin/spend", label: dict.channels.adminSpendTitle, icon: Wallet },
    { href: "/privacy", label: dict.app.privacyLink, icon: ShieldCheck },
  ];

  const content = (isMobile: boolean) => (
    <div
      className="flex h-full w-full flex-col select-none"
      style={{ backgroundColor: "var(--bg-sidebar)", color: "var(--text-primary)" }}
    >
      {/* Top rail header */}
      <div className="flex h-[54px] shrink-0 items-center justify-between px-3">
        <Link
          href="/"
          onClick={isMobile ? onCloseMobile : undefined}
          className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-[var(--bg-hover)] transition"
        >
          <Sprout className="h-4.5 w-4.5 text-[var(--accent)]" />
          <span className="font-display text-[19px] font-medium tracking-tight leading-none">
            {dict.app.name}
          </span>
        </Link>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            aria-label="Search plots"
            className="btn-ghost flex h-8 w-8 items-center justify-center"
          >
            <Search className="h-4 w-4" />
          </button>
          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close sidebar"
              className="btn-ghost flex h-8 w-8 items-center justify-center"
            >
              <X className="h-4 w-4" />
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
      </div>

      {/* Primary quiet actions */}
      <div className="px-2.5 pb-2 space-y-1 shrink-0">
        <Link
          href="/plots/new"
          onClick={isMobile ? onCloseMobile : undefined}
          data-testid="register-plot-cta"
          className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition"
        >
          <span className="flex h-5.5 w-5.5 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)]">
            <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
          </span>
          <span>{dict.home.registerPlot}</span>
        </Link>

        {searchOpen && (
          <input
            autoFocus
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={dict.home.searchPlaceholder}
            data-testid="plot-search-input"
            className="h-8.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)]"
          />
        )}
      </div>

      {/* Quiet scrollable plot list — zero card chrome */}
      <div className="flex-1 overflow-y-auto px-2 pb-4 pt-2 space-y-5">
        {needsVisit.length > 0 && (
          <div className="space-y-0.5">
            <p className="px-2.5 pb-1 text-[11px] font-medium text-[var(--warn)]">
              {dict.home.needsVisitBadge}
            </p>
            {needsVisit.map((p) => {
              const active = pathname === `/plots/${p.id}`;
              return (
                <Link
                  key={p.id}
                  href={`/plots/${p.id}`}
                  onClick={isMobile ? onCloseMobile : undefined}
                  data-testid={`plot-card-${p.id}`}
                  className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13.5px] transition ${
                    active
                      ? "bg-[var(--bg-active)] text-[var(--text-primary)] font-medium"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--warn)]" />
                  <span className="truncate">{p.name}</span>
                </Link>
              );
            })}
          </div>
        )}

        <div className="space-y-0.5">
          <p className="px-2.5 pb-1 text-[11px] font-medium text-[var(--text-muted)]">
            {user?.role === "agent" ? dict.home.greetingAgent : dict.home.greetingFarmer}
          </p>
          {recent.length === 0 && needsVisit.length === 0 ? (
            <p className="px-2.5 py-2 text-[12.5px] text-[var(--text-muted)]">
              {dict.home.emptyTitle}
            </p>
          ) : (
            recent.map((p) => {
              const active = pathname === `/plots/${p.id}`;
              return (
                <Link
                  key={p.id}
                  href={`/plots/${p.id}`}
                  onClick={isMobile ? onCloseMobile : undefined}
                  data-testid={`plot-card-${p.id}`}
                  className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[13.5px] transition ${
                    active
                      ? "bg-[var(--bg-active)] text-[var(--text-primary)] font-medium"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span className="truncate">{p.name}</span>
                </Link>
              );
            })
          )}
        </div>
      </div>

      {/* Footer: clean popover menu for language, theme, tools & sign out */}
      <div className="relative shrink-0 p-2 border-t border-[var(--border-subtle)]">
        {menuOpen && (
          <>
            <button
              type="button"
              aria-label="Close account menu"
              onClick={() => setMenuOpen(false)}
              className="fixed inset-0 z-20 cursor-default"
            />
            <div
              className="absolute bottom-[calc(100%+6px)] left-2 right-2 z-30 rounded-2xl border border-[var(--border-strong)] p-1.5 shadow-xl animate-fade-up"
              style={{ backgroundColor: "var(--bg-elevated)" }}
            >
              <div className="px-2 py-1.5 space-y-1">
                {tools.map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <Link
                      key={tool.href}
                      href={tool.href}
                      onClick={() => {
                        setMenuOpen(false);
                        if (isMobile) onCloseMobile();
                      }}
                      className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition"
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{tool.label}</span>
                    </Link>
                  );
                })}
              </div>

              <div className="my-1 border-t border-[var(--border-subtle)]" />

              {/* Theme + language */}
              <div className="flex items-center justify-between gap-2 px-2 py-1.5">
                <div className="flex items-center gap-0.5 rounded-lg bg-[var(--bg-subtle)] p-0.5" role="group" aria-label="Language">
                  {SUPPORTED_LANGUAGES.map((opt) => (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => setLanguage(opt.code as Language)}
                      data-testid={`lang-${opt.code}`}
                      className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                        language === opt.code
                          ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs"
                          : "text-[var(--text-secondary)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label="Toggle theme"
                  data-testid="theme-toggle-btn"
                  className="btn-ghost flex h-7 w-7 items-center justify-center"
                >
                  {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                </button>
              </div>

              {isMachineTranslated(language) && (
                <p
                  data-testid="translation-review-badge"
                  className="px-3 pb-1 text-[10px] text-[var(--warn)]"
                >
                  NEEDS NATIVE REVIEW
                </p>
              )}

              <div className="my-1 border-t border-[var(--border-subtle)]" />

              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="flex w-full items-center gap-2.5 rounded-lg px-4 py-1.5 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{dict.app.signOut}</span>
              </button>
            </div>
          </>
        )}

        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          data-testid="sidebar-user-menu-btn"
          className="flex w-full items-center justify-between gap-2 rounded-xl px-2 py-2 hover:bg-[var(--bg-hover)] transition"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[11px] font-semibold text-[var(--accent-fg)]">
              {initials}
            </div>
            <div className="min-w-0 text-left leading-tight">
              <p className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                {user?.full_name || user?.email || dict.app.name}
              </p>
              <p className="truncate text-[11px] capitalize text-[var(--text-muted)]">
                {user?.role || ""}
              </p>
            </div>
          </div>
          <MoreHorizontal className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={`hidden lg:flex h-full shrink-0 border-r border-[var(--border-subtle)] transition-[width] duration-200 overflow-hidden ${
          open ? "w-[252px]" : "w-0 border-r-0"
        }`}
      >
        <div className="w-[252px] h-full">{content(false)}</div>
      </aside>

      {open && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Close sidebar overlay"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/35 backdrop-blur-[1px]"
          />
          <aside className="relative z-10 h-full w-[272px] max-w-[84vw] shadow-2xl">
            {content(true)}
          </aside>
        </div>
      )}
    </>
  );
}
