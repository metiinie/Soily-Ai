"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  getDictionary,
  hasLoadedDictionary,
  registerLanguageDictionary,
  SUPPORTED_LANGUAGES,
  type SupportedLanguageEntry,
  type TranslationDict,
} from "@/i18n";
import {
  listOfflineDrafts,
  subscribeCrossTabDraftUpdates,
  syncOfflineDrafts,
} from "@/lib/offline-sync";
import type { Language, UserProfile } from "@/lib/types";

export interface AppRuntimeConfig {
  env?: string;
  speechEnabled: boolean;
  speechProvider: string;
  zeroKeyMode: boolean;
  rulesValidated: boolean;
  rulesVersion: string;
  rulesSourceSystem?: string;
  supportedLanguages?: SupportedLanguageEntry[];
}

export type ThemeMode = "light" | "dark";

interface AppContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  theme: ThemeMode;
  setTheme: (t: ThemeMode) => void;
  toggleTheme: () => void;
  dict: TranslationDict;
  config: AppRuntimeConfig;
  user: UserProfile | null;
  setUser: (u: UserProfile | null) => void;
  refreshUser: () => Promise<void>;
  isOnline: boolean;
  pendingDraftsCount: number;
  syncingDrafts: boolean;
  syncNow: () => Promise<{ synced: number; failed: number; remaining: number }>;
}

const CONFIG_CACHE_KEY = "soily_config_cache_v1";
const THEME_KEY = "soily_theme_v1";

const DEFAULT_CONFIG: AppRuntimeConfig = {
  speechEnabled: true,
  speechProvider: "mock-speech",
  zeroKeyMode: true,
  rulesValidated: false,
  rulesVersion: "0.1.0-sample",
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>("en");
  const [theme, setThemeState] = useState<ThemeMode>("light");
  const [config, setConfig] = useState<AppRuntimeConfig>(DEFAULT_CONFIG);
  const [user, setUser] = useState<UserProfile | null>(null);
  const userRef = useRef<UserProfile | null>(null);
  userRef.current = user;
  const [isOnline, setIsOnline] = useState(true);
  const [pendingDraftsCount, setPendingDraftsCount] = useState(0);
  const [syncingDrafts, setSyncingDrafts] = useState(false);

  const setTheme = useCallback((t: ThemeMode) => {
    setThemeState(t);
    if (typeof window !== "undefined") {
      document.documentElement.dataset.theme = t;
      localStorage.setItem(THEME_KEY, t);
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [theme, setTheme]);

  const refreshDraftCount = useCallback(() => {
    void listOfflineDrafts().then((all) => setPendingDraftsCount(all.length));
  }, []);

  const syncNow = useCallback(async () => {
    setSyncingDrafts(true);
    try {
      const res = await syncOfflineDrafts();
      setPendingDraftsCount(res.remaining);
      if (res.synced > 0 && typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("soily-plots-changed"));
      }
      return res;
    } finally {
      setSyncingDrafts(false);
    }
  }, []);

  const syncEligibleDrafts = useCallback(() => {
    if (!userRef.current || typeof window === "undefined") return;
    void listOfflineDrafts().then((drafts) => {
      if (
        drafts.some(
          (d) =>
            d.status === "pending" ||
            (d.status === "failed" && Boolean(d.last_error?.includes("Session expired")))
        )
      ) {
        void syncNow();
      }
    });
  }, [syncNow]);

  const refreshUser = async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { user: UserProfile | null };
        setUser(data.user);
      } else {
        setUser(null);
      }
    } catch {
      // Keep current user if offline
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;

    const savedTheme = localStorage.getItem(THEME_KEY);
    if (savedTheme === "dark" || savedTheme === "light") {
      setThemeState(savedTheme);
      document.documentElement.dataset.theme = savedTheme;
    } else {
      document.documentElement.dataset.theme = "light";
    }

    const savedLang = localStorage.getItem("soily_lang");
    if (savedLang && SUPPORTED_LANGUAGES.some((l) => l.code === savedLang)) {
      setLanguageState(savedLang as Language);
    }

    try {
      const cachedCfg = localStorage.getItem(CONFIG_CACHE_KEY);
      if (cachedCfg) setConfig(JSON.parse(cachedCfg) as AppRuntimeConfig);
    } catch {
      // Ignore invalid cache
    }

    setIsOnline(navigator.onLine);
    refreshDraftCount();

    fetch("/api/config", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => {
        if (c) {
          setIsOnline(true);
          setConfig(c as AppRuntimeConfig);
          try {
            localStorage.setItem(CONFIG_CACHE_KEY, JSON.stringify(c));
          } catch {
            // Ignore
          }
        }
      })
      .catch(() => {});

    void refreshUser();

    const onOnline = () => {
      setIsOnline(true);
      syncEligibleDrafts();
    };
    const onOffline = () => setIsOnline(false);
    const onDraftsChanged = () => refreshDraftCount();
    const unsubCrossTab = subscribeCrossTabDraftUpdates(refreshDraftCount);
    const onError = (ev: ErrorEvent) => {
      if (!ev.message) return;
      fetch("/api/client-errors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: ev.message.slice(0, 400),
          route: window.location.pathname,
        }),
      }).catch(() => {});
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("soily-drafts-changed", onDraftsChanged);
    window.addEventListener("error", onError);
    return () => {
      unsubCrossTab();
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("soily-drafts-changed", onDraftsChanged);
      window.removeEventListener("error", onError);
    };
  }, [refreshDraftCount, syncEligibleDrafts]);

  // Automatically flush queued pending (or 401 session-expired) offline drafts on online login
  // Other "failed" drafts remain inspectable with their error until the user taps Retry / Sync now
  useEffect(() => {
    if (!user || !isOnline) return;
    syncEligibleDrafts();
  }, [user, isOnline, syncEligibleDrafts]);

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    if (typeof window !== "undefined") {
      localStorage.setItem("soily_lang", lang);
    }
    if (!hasLoadedDictionary(lang)) {
      fetch(`/api/i18n/${encodeURIComponent(lang)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { dictionary?: Record<string, unknown> } | null) => {
          if (data?.dictionary) {
            registerLanguageDictionary(lang, data.dictionary);
            setLanguageState((curr) => (curr === lang ? (`${lang}` as Language) : curr));
          }
        })
        .catch(() => {});
    }
    if (user) {
      fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: lang }),
      }).catch(() => {});
    }
  };

  const dict = getDictionary(language);

  return (
    <AppContext.Provider
      value={{
        language,
        setLanguage,
        theme,
        setTheme,
        toggleTheme,
        dict,
        config,
        user,
        setUser,
        refreshUser,
        isOnline,
        pendingDraftsCount,
        syncingDrafts,
        syncNow,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
