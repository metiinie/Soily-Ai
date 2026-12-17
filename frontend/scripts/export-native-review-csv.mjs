import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..", "..");
const I18N_DIR = path.resolve(__dirname, "..", "src", "i18n");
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

function csvCell(value) {
  const s = String(value ?? "");
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildNeedsNativeReviewCsv() {
  const en = JSON.parse(fs.readFileSync(path.join(I18N_DIR, "en.json"), "utf-8"));
  const am = JSON.parse(fs.readFileSync(path.join(I18N_DIR, "am.json"), "utf-8"));
  const om = JSON.parse(fs.readFileSync(path.join(I18N_DIR, "om.json"), "utf-8"));

  const amStatus = am._meta?.status || "UNKNOWN";
  const omStatus = om._meta?.status || "UNKNOWN";

  const enFlat = flattenStrings(en);
  const amFlat = flattenStrings(am);
  const omFlat = flattenStrings(om);

  const allKeys = Array.from(
    new Set([...Object.keys(enFlat), ...Object.keys(amFlat), ...Object.keys(omFlat)])
  );

  const rows = [
    ["key", "en_reference", "am_text", "am_status", "om_text", "om_status", "native_reviewer_notes"],
  ];

  for (const key of allKeys) {
    const amText = amFlat[key] ?? "";
    const omText = omFlat[key] ?? "";
    const amNeedsReview =
      amStatus.includes("NEEDS NATIVE REVIEW") || amText.includes("NEEDS NATIVE REVIEW");
    const omNeedsReview =
      omStatus.includes("NEEDS NATIVE REVIEW") || omText.includes("NEEDS NATIVE REVIEW");

    if (!amNeedsReview && !omNeedsReview) continue;

    rows.push([
      key,
      enFlat[key] ?? "",
      amText,
      amNeedsReview ? "NEEDS NATIVE REVIEW" : amStatus,
      omText,
      omNeedsReview ? "NEEDS NATIVE REVIEW" : omStatus,
      "",
    ]);
  }

  return "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}

const outPath = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_OUT;
fs.mkdirSync(path.dirname(outPath), { recursive: true });
const csv = buildNeedsNativeReviewCsv();
fs.writeFileSync(outPath, csv, "utf-8");
console.log(`Exported NEEDS NATIVE REVIEW strings to ${outPath}`);
