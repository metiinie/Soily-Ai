import languagesConfig from "../../../config/languages.json";
import en from "./en.json";
import am from "./am.json";
import om from "./om.json";
import type { Language } from "@/lib/types";

export type TranslationDict = typeof en;

export interface SupportedLanguageEntry {
  code: string;
  label: string;
  name: string;
  nativeName: string;
  rtl: boolean;
  speechSupported: boolean;
}

export const SUPPORTED_LANGUAGES: SupportedLanguageEntry[] = languagesConfig.languages;

const DICTS: Record<string, TranslationDict> = {
  en,
  am: am as TranslationDict,
  om: om as TranslationDict,
};

function mergeWithFallback(base: Record<string, unknown>, partial: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(partial)) {
    if (v && typeof v === "object" && !Array.isArray(v) && base[k] && typeof base[k] === "object") {
      out[k] = mergeWithFallback(base[k] as Record<string, unknown>, v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function registerLanguageDictionary(code: string, dict: Record<string, unknown>): void {
  DICTS[code] = mergeWithFallback(
    en as unknown as Record<string, unknown>,
    dict
  ) as unknown as TranslationDict;
}

export function hasLoadedDictionary(lang: Language): boolean {
  return Boolean(DICTS[lang]);
}

export function getDictionary(lang: Language): TranslationDict {
  return DICTS[lang] || DICTS.en;
}

export function isMachineTranslated(lang: Language): boolean {
  const dict = getDictionary(lang);
  return dict._meta.status === "NEEDS NATIVE REVIEW";
}
