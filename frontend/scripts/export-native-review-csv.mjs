import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..", "..");
const I18N_DIR = path.resolve(__dirname, "..", "src", "i18n");
const CONFIG_PATH = path.join(ROOT_DIR, "config", "languages.json");
const PKG_PATH = path.resolve(__dirname, "..", "package.json");
const DEFAULT_OUT = path.join(ROOT_DIR, "docs", "translations-needs-native-review.csv");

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

function classifyPriority(key) {
  if (
    key === "app.demoBanner" ||
    key.startsWith("register.consent") ||
    key.startsWith("privacy.") ||
    key.startsWith("sharing.") ||
    key === "snapshot.indicativeBadge" ||
    key === "harvest.analyticsOnlyNote"
  ) {
    return { tier: "P0-critical", rank: 0, flow: key.split(".")[0] };
  }
  if (
    key.startsWith("auth.") ||
    key.startsWith("register.") ||
    key.startsWith("snapshot.") ||
    key.startsWith("plan.") ||
    key.startsWith("explain.") ||
    key.startsWith("harvest.") ||
    key.startsWith("app.")
  ) {
    return { tier: "P1-core", rank: 1, flow: key.split(".")[0] };
  }
  return { tier: "P2-secondary", rank: 2, flow: key.split(".")[0] };
}

function csvCell(value) {
  const s = String(value ?? "");
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildNeedsNativeReviewCsv() {
  const config = fs.existsSync(CONFIG_PATH)
    ? JSON.parse(fs.readFileSync(CONFIG_PATH, "utf-8"))
    : { languages: [{ code: "en" }, { code: "am" }, { code: "om" }] };
  const pkg = fs.existsSync(PKG_PATH)
    ? JSON.parse(fs.readFileSync(PKG_PATH, "utf-8"))
    : { version: "0.1.0" };

  const en = JSON.parse(fs.readFileSync(path.join(I18N_DIR, "en.json"), "utf-8"));
  const enFlat = flattenStrings(en);

  const reviewLocales = config.languages
    .map((l) => l.code)
    .filter((code) => code !== "en" && fs.existsSync(path.join(I18N_DIR, `${code}.json`)))
    .map((code) => {
      const json = JSON.parse(fs.readFileSync(path.join(I18N_DIR, `${code}.json`), "utf-8"));
      return {
        code,
        status: json._meta?.status || "UNKNOWN",
        flat: flattenStrings(json),
      };
    });

  const allKeys = Array.from(
    new Set([
      ...Object.keys(enFlat),
      ...reviewLocales.flatMap((l) => Object.keys(l.flat)),
    ])
  ).sort((a, b) => {
    const pa = classifyPriority(a);
    const pb = classifyPriority(b);
    if (pa.rank !== pb.rank) return pa.rank - pb.rank;
    return a.localeCompare(b);
  });

  const header = ["priority_tier", "flow_area", "key", "en_reference"];
  for (const loc of reviewLocales) {
    header.push(`${loc.code}_text`, `${loc.code}_status`);
  }
  header.push(
    "reviewer",
    "review_date",
    "app_version",
    "unresolved_terms",
    "second_reviewer_approval",
    "native_reviewer_notes"
  );

  const rows = [header];
  for (const key of allKeys) {
    const anyNeedsReview = reviewLocales.some((loc) => {
      const t = loc.flat[key] ?? "";
      return loc.status.includes("NEEDS NATIVE REVIEW") || t.includes("NEEDS NATIVE REVIEW");
    });
    if (!anyNeedsReview) continue;

    const meta = classifyPriority(key);
    const row = [meta.tier, meta.flow, key, enFlat[key] ?? ""];
    for (const loc of reviewLocales) {
      const text = loc.flat[key] ?? "";
      const needs = loc.status.includes("NEEDS NATIVE REVIEW") || text.includes("NEEDS NATIVE REVIEW");
      row.push(text, needs ? "NEEDS NATIVE REVIEW" : loc.status);
    }
    row.push(
      "", // reviewer
      "", // review_date
      String(pkg.version || "0.1.0"), // app_version
      "", // unresolved_terms
      meta.tier === "P0-critical" ? "REQUIRED (2nd reviewer)" : "Optional", // second_reviewer_approval
      "" // native_reviewer_notes
    );
    rows.push(row);
  }

  return "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}

const outPath = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_OUT;
fs.mkdirSync(path.dirname(outPath), { recursive: true });
const csv = buildNeedsNativeReviewCsv();
fs.writeFileSync(outPath, csv, "utf-8");
console.log(`Exported prioritized NEEDS NATIVE REVIEW strings to ${outPath}`);
