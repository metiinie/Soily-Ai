import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const I18N_DIR = path.resolve(__dirname, "..", "src", "i18n");

const CRITICAL_SAFETY_AND_CONSENT_PREFIXES = [
  "app.demoBanner",
  "register.consentLabel",
  "register.consentRequired",
  "snapshot.indicativeBadge",
  "harvest.analyticsOnlyNote",
  "privacy.",
  "sharing.consentDeclaration",
  "sharing.consentCenterDesc",
];

function flattenStrings(obj, prefix = "", out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    if (k === "_meta") continue;
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      flattenStrings(v, key, out);
    } else if (typeof v === "string") {
      out[key] = v;
    }
  }
  return out;
}

function isCriticalKey(key) {
  return CRITICAL_SAFETY_AND_CONSENT_PREFIXES.some((p) =>
    p.endsWith(".") ? key.startsWith(p) : key === p
  );
}

const en = JSON.parse(fs.readFileSync(path.join(I18N_DIR, "en.json"), "utf-8"));
const enFlat = flattenStrings(en);
const enKeys = Object.keys(enFlat);

const report = { locales: {} };
let hasCriticalLeakage = false;

for (const code of ["am", "om"]) {
  const filePath = path.join(I18N_DIR, `${code}.json`);
  const json = JSON.parse(fs.readFileSync(filePath, "utf-8"));
  const flat = flattenStrings(json);

  const missingFallbackKeys = [];
  const criticalEnglishLeakage = [];

  for (const key of enKeys) {
    const val = (flat[key] || "").trim();
    if (!val) {
      missingFallbackKeys.push(key);
      if (isCriticalKey(key)) criticalEnglishLeakage.push(`${key} (missing)`);
      continue;
    }
    if (isCriticalKey(key) && val === enFlat[key].trim()) {
      criticalEnglishLeakage.push(`${key} (identical to English)`);
    }
    if (
      isCriticalKey(key) &&
      (val.includes("NEEDS NATIVE REVIEW") || val.includes("[TRANSLATE"))
    ) {
      criticalEnglishLeakage.push(`${key} (untranslated placeholder tag)`);
    }
  }

  if (criticalEnglishLeakage.length > 0) hasCriticalLeakage = true;

  report.locales[code] = {
    meta_status: json._meta?.status || "UNKNOWN",
    total_en_keys: enKeys.length,
    translated_keys: enKeys.length - missingFallbackKeys.length,
    missing_fallback_keys: missingFallbackKeys,
    critical_english_leakage: criticalEnglishLeakage,
  };
}

console.log(JSON.stringify(report, null, 2));
if (hasCriticalLeakage) {
  console.error("[i18n:audit] Critical consent/safety English leakage detected.");
  process.exit(1);
}
