"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { getDictionary, type TranslationDict } from "@/i18n";
import type { Language, UserProfile } from "@/lib/types";

export interface AppRuntimeConfig {
  speechEnabled: boolean;
  speechProvider: string;
  zeroKeyMode: boolean;
  rulesValidated: boolean;
  rulesVersion: string;
}

interface AppContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  dict: TranslationDict;
  config: AppRuntimeConfig;
  user: UserProfile | null;
  setUser: (u: UserProfile | null) => void;
  refreshUser: () => Promise<void>;
}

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
  const [config, setConfig] = useState<AppRuntimeConfig>(DEFAULT_CONFIG);
  const [user, setUser] = useState<UserProfile | null>(null);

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
      setUser(null);
    }
  };

  useEffect(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem("soily_lang") : null;
    if (saved === "en" || saved === "am" || saved === "om") {
      setLanguageState(saved);
    }

    fetch("/api/config", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => {
        if (c) setConfig(c as AppRuntimeConfig);
      })
      .catch(() => {});

    void refreshUser();
  }, []);

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    if (typeof window !== "undefined") {
      localStorage.setItem("soily_lang", lang);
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
      value={{ language, setLanguage, dict, config, user, setUser, refreshUser }}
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
