"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, Building2, CloudOff, FileCheck2, LogOut, RefreshCw, ShieldCheck, Sprout, Wifi } from "lucide-react";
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
    <header className="sticky top-0 z-40 bg-emerald-900 text-white shadow-sm">
      <div className="mx-auto flex max-w-lg flex-wrap items-center justify-between gap-2 px-3 py-2">
        <Link href="/" className="flex items-center gap-2 min-h-[40px]">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-700">
            <Sprout className="h-4 w-4 text-lime-300" aria-hidden="true" />
          </span>
          <div className="leading-tight">
            <span className="block text-sm font-bold tracking-tight">{dict.app.name}</span>
            {config.zeroKeyMode && (
              <span className="block text-[10px] text-emerald-200">{dict.app.zeroKeyMode}</span>
            )}
          </div>
        </Link>

        <div className="flex flex-wrap items-center gap-1">
          <div className="flex rounded-lg bg-emerald-950/60 p-0.5" role="group" aria-label="Language">
            {SUPPORTED_LANGUAGES.map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => setLanguage(opt.code as Language)}
                data-testid={`lang-${opt.code}`}
                title={opt.nativeName}
                className={`min-h-[36px] min-w-[36px] rounded-md px-2 text-xs font-bold transition ${
                  language === opt.code
                    ? "bg-lime-300 text-emerald-950"
                    : "text-emerald-100 hover:bg-emerald-800"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {user && user.role !== "partner" && (
            <Link
              href="/orgs"
              title={dict.orgs.title}
              aria-label={dict.orgs.title}
              data-testid="header-orgs-link"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg bg-emerald-800 hover:bg-emerald-700"
            >
              <Building2 className="h-4 w-4" />
            </Link>
          )}

          {user && user.role !== "partner" && (
            <Link
              href="/learning"
              title={dict.learning.title}
              aria-label={dict.learning.title}
              data-testid="header-learning-link"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg bg-emerald-800 hover:bg-emerald-700"
            >
              <Activity className="h-4 w-4" />
            </Link>
          )}

          {user && (
            <Link
              href={user.role === "partner" ? "/partner" : "/consent"}
              title={
                user.role === "partner"
                  ? dict.sharing.partnerPortalTitle
                  : dict.sharing.consentCenterTitle
              }
              aria-label={
                user.role === "partner"
                  ? dict.sharing.partnerPortalTitle
                  : dict.sharing.consentCenterTitle
              }
              data-testid="header-consent-link"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg bg-emerald-800 hover:bg-emerald-700"
            >
              <FileCheck2 className="h-4 w-4" />
            </Link>
          )}

          <Link
            href="/privacy"
            title={dict.app.privacyLink}
            aria-label={dict.app.privacyLink}
            data-testid="header-privacy-link"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg bg-emerald-800 hover:bg-emerald-700"
          >
            <ShieldCheck className="h-4 w-4" />
          </Link>

          {user && (
            <button
              type="button"
              onClick={handleSignOut}
              title={dict.app.signOut}
              aria-label={dict.app.signOut}
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg bg-emerald-800 hover:bg-emerald-700"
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
          className={`flex items-center justify-between gap-2 px-3 py-1.5 text-[11px] font-semibold ${
            isOnline ? "bg-sky-900 text-sky-100" : "bg-stone-800 text-amber-200"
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
              <span>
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
              className="flex items-center gap-1 rounded-md bg-white/15 px-2 py-1 text-[11px] font-bold text-white"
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
          className="bg-emerald-950 px-3 py-1 text-center text-[10px] font-semibold text-emerald-200"
        >
          NEEDS NATIVE REVIEW ({language.toUpperCase()})
        </div>
      )}
    </header>
  );
}
