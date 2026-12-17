import fs from "fs";
import path from "path";

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const dataDir = process.env.SOILY_DATA_DIR || path.resolve(process.cwd(), ".soily-data");
const backupRoot = process.env.SOILY_BACKUP_DIR || path.resolve(process.cwd(), "backups");
const targetDir = path.join(backupRoot, `soily-backup-${stamp}`);

fs.mkdirSync(targetDir, { recursive: true });

if (fs.existsSync(dataDir)) {
  fs.cpSync(dataDir, path.join(targetDir, "soily-data"), { recursive: true });
  console.log(`[backup] Copied local data directory to ${targetDir}`);
} else {
  console.log(`[backup] No local .soily-data directory found at ${dataDir}`);
}

const rulesSrc = process.env.SOILY_RULES_PATH
  ? path.resolve(process.env.SOILY_RULES_PATH)
  : path.resolve(process.cwd(), "data", "agronomy_rules.json");

if (fs.existsSync(rulesSrc)) {
  fs.copyFileSync(rulesSrc, path.join(targetDir, "agronomy_rules.json"));
}

const manifest = {
  created_at: new Date().toISOString(),
  env: process.env.SOILY_ENV || process.env.NODE_ENV || "development",
  supabase_configured: Boolean(process.env.SUPABASE_URL),
  rules_path: rulesSrc,
};
fs.writeFileSync(path.join(targetDir, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(`[backup] Backup manifest written to ${path.join(targetDir, "manifest.json")}`);
