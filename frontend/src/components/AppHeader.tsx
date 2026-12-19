"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Building2,
  CloudOff,
  FileCheck2,
  Home,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Sprout,
  Wifi,
} from "lucide-react";
import { isMachineTranslated, SUPPORTED_LANGUAGES } from "@/i18n";
import { useApp } from "./AppContext";
import { DemoGuidanceBanner } from "./DemoGuidanceBanner";
import type { Language } from "@/lib/types";

export function AppHeader() {
  const {
    language,
    setLanguage,
    dict,
    user,
    setUser,
    config,
    isOnline,
    pendingDraftsCount,
    syncingDrafts,
    syncNow,
  } = useApp();
  const router = useRouter();

  const handleSignOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.push("/login");
  };

  return (
    <header className="sticky top-0 z-40 bg-[#123826]/95 text-white shadow-[0_4px_16px_-4px_rgba(18,56,38,0.35)] backdrop-blur-md">
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
        <Link href="/" className="flex min-h-[40px] items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 to-emerald-800 ring-1 ring-lime-300/35 shadow-inner">
            <Sprout className="h-4.5 w-4.5 text-lime-300" aria-hidden="true" />
          </span>
          <div className="leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="text-[15px] font-extrabold tracking-tight text-white">
                {dict.app.name}
              </span>
              {config.zeroKeyMode && (
                <span className="rounded-full bg-emerald-800/90 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-lime-200 ring-1 ring-lime-300/25">
                  Demo
                </span>
              )}
            </div>
            {config.zeroKeyMode && (
              <span className="block text-[10px] font-medium text-emerald-200/85 line-clamp-1">
                {dict.app.zeroKeyMode}
              </span>
            )}
          </div>
        </Link>

        <div className="flex items-center gap-1.5">
          <div
            className="flex rounded-xl bg-black/25 p-0.5 ring-1 ring-white/10"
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
                className={`min-h-[34px] min-w-[34px] rounded-lg px-2 text-[11px] font-extrabold transition-all ${
                  language === opt.code
                    ? "bg-lime-300 text-[#0f2e1e] shadow-xs"
                    : "text-emerald-100/85 hover:bg-white/10 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {!user && (
            <Link
              href="/privacy"
              title={dict.app.privacyLink}
              aria-label={dict.app.privacyLink}
              data-testid="header-privacy-link"
              className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl bg-white/10 text-emerald-100 ring-1 ring-white/10 transition hover:bg-white/20"
            >
              <ShieldCheck className="h-4 w-4" />
            </Link>
          )}

          {user && (
            <button
              type="button"
              onClick={handleSignOut}
              title={dict.app.signOut}
              aria-label={dict.app.signOut}
              className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl bg-white/10 text-emerald-100 ring-1 ring-white/10 transition hover:bg-white/20 active:scale-95"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Visible Sync & Connectivity Status */}
      {(!isOnline || pendingDraftsCount > 0 || syncingDrafts) && (
        <div
          data-testid="sync-status-bar"
          className={`flex items-center justify-between gap-2 px-3.5 py-1.5 text-[11px] font-semibold ${
            isOnline ? "bg-sky-900/95 text-sky-100" : "bg-stone-900 text-amber-200"
          }`}
        >
          <div className="flex items-center gap-1.5">
            {isOnline ? (
              <Wifi className="h-3.5 w-3.5 text-lime-300" />
            ) : (
              <CloudOff className="h-3.5 w-3.5 text-amber-300" />
            )}
            <span>{isOnline ? dict.app.syncOnline : dict.app.syncOffline}</span>
            {pendingDraftsCount > 0 && (
              <span className="tabular-nums">
                · {pendingDraftsCount} {dict.app.syncPending}
              </span>
            )}
          </div>
          {isOnline && pendingDraftsCount > 0 && (
            <button
              type="button"
              onClick={() => void syncNow()}
              disabled={syncingDrafts}
              data-testid="header-sync-now-btn"
              className="flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-white/25"
            >
              <RefreshCw className={`h-3 w-3 ${syncingDrafts ? "animate-spin" : ""}`} />
              <span>{syncingDrafts ? dict.app.syncing : dict.app.syncNow}</span>
            </button>
          )}
        </div>
      )}

      <DemoGuidanceBanner />

      {isMachineTranslated(language) && (
        <div
          data-testid="translation-review-badge"
          className="bg-[#0b2619] px-3 py-1 text-center text-[10px] font-semibold tracking-wide text-emerald-200/90"
        >
          NEEDS NATIVE REVIEW ({language.toUpperCase()})
        </div>
      )}
    </header>
  );
}

export function MobileBottomNav() {
  const { user, dict } = useApp();
  const pathname = usePathname();

  if (!user || pathname === "/login" || pathname.startsWith("/share/")) {
    return null;
  }

  const isPartner = user.role === "partner";

  const items = isPartner
    ? [
        {
          href: "/partner",
          label: "Portal",
          title: dict.sharing.partnerPortalTitle,
          testId: "header-consent-link",
          icon: FileCheck2,
          active: pathname.startsWith("/partner"),
        },
        {
          href: "/privacy",
          label: "Privacy",
          title: dict.app.privacyLink,
          testId: "header-privacy-link",
          icon: ShieldCheck,
          active: pathname.startsWith("/privacy"),
        },
      ]
    : [
        {
          href: "/",
          label: "Plots",
          title: dict.home.greetingFarmer,
          testId: "nav-plots-link",
          icon: Home,
          active: pathname === "/" || pathname.startsWith("/plots"),
        },
        {
          href: "/orgs",
          label: "Orgs",
          title: dict.orgs.title,
          testId: "header-orgs-link",
          icon: Building2,
          active: pathname.startsWith("/orgs"),
        },
        {
          href: "/learning",
          label: "Eval",
          title: dict.learning.title,
          testId: "header-learning-link",
          icon: Activity,
          active: pathname.startsWith("/learning"),
        },
        {
          href: "/consent",
          label: "Share",
          title: dict.sharing.consentCenterTitle,
          testId: "header-consent-link",
          icon: FileCheck2,
          active: pathname.startsWith("/consent"),
        },
        {
          href: "/privacy",
          label: "Privacy",
          title: dict.app.privacyLink,
          testId: "header-privacy-link",
          icon: ShieldCheck,
          active: pathname.startsWith("/privacy"),
        },
      ];

  return (
    <nav
      aria-label="Primary navigation"
      className="sticky bottom-0 z-40 border-t border-[#e5dfd0] bg-white/95 px-2 py-1.5 backdrop-blur-md shadow-[0_-6px_20px_-8px_rgba(18,56,38,0.12)]"
    >
      <div className={`grid gap-1 ${isPartner ? "grid-cols-2" : "grid-cols-5"}`}>
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              title={item.title}
              aria-label={item.title}
              data-testid={item.testId}
              className={`flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 transition-all ${
                item.active
                  ? "bg-emerald-900/10 text-[#123826] font-extrabold"
                  : "text-stone-500 font-semibold hover:bg-stone-100 hover:text-stone-800"
              }`}
            >
              <Icon
                className={`h-4.5 w-4.5 ${item.active ? "text-[#1a5338]" : "text-stone-500"}`}
                aria-hidden="true"
              />
              <span className="max-w-full truncate text-[10px] leading-none">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
