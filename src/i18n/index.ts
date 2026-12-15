import en from "./en.json";
import am from "./am.json";
import om from "./om.json";
import type { Language } from "@/lib/types";

export type TranslationDict = typeof en;

const DICTS: Record<Language, TranslationDict> = {
  en,
  am: am as TranslationDict,
  om: om as TranslationDict,
};

export function getDictionary(lang: Language): TranslationDict {
  return DICTS[lang] || DICTS.en;
}

export function isMachineTranslated(lang: Language): boolean {
  const dict = getDictionary(lang);
  return dict._meta.status === "NEEDS NATIVE REVIEW";
}
