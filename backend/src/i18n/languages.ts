import fs from "fs";
import path from "path";
import { z } from "zod";

export interface LanguageConfigEntry {
  code: string;
  label: string;
  name: string;
  nativeName: string;
  rtl: boolean;
  speechSupported: boolean;
}

export interface LanguagesRegistryFile {
  defaultLanguage: string;
  languages: LanguageConfigEntry[];
}

function findConfigPath(): string | null {
  const envPath = process.env.SOILY_LANGUAGES_PATH;
  if (envPath && fs.existsSync(envPath)) return envPath;
  const candidates = [
    path.resolve(process.cwd(), "config", "languages.json"),
    path.resolve(process.cwd(), "..", "config", "languages.json"),
    path.resolve(__dirname, "..", "..", "..", "config", "languages.json"),
    path.resolve(__dirname, "..", "..", "..", "..", "config", "languages.json"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

export function loadLanguagesRegistry(): LanguagesRegistryFile {
  const cfgPath = findConfigPath();
  if (cfgPath) {
    try {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf-8")) as LanguagesRegistryFile;
      if (Array.isArray(parsed.languages) && parsed.languages.length > 0) {
        return parsed;
      }
    } catch {
      // Fallback below
    }
  }
  return {
    defaultLanguage: "en",
    languages: [
      { code: "en", label: "EN", name: "English", nativeName: "English", rtl: false, speechSupported: true },
      { code: "am", label: "አማ", name: "Amharic", nativeName: "አማርኛ", rtl: false, speechSupported: true },
      { code: "om", label: "OM", name: "Afaan Oromo", nativeName: "Afaan Oromoo", rtl: false, speechSupported: true },
    ],
  };
}

export function isSupportedLanguage(code: string): boolean {
  const reg = loadLanguagesRegistry();
  return reg.languages.some((l) => l.code === code);
}

export function createLanguageSchema() {
  return z
    .string()
    .trim()
    .min(2)
    .max(10)
    .refine((c) => isSupportedLanguage(c), {
      message: "Unsupported language code (must be defined in config/languages.json)",
    });
}
