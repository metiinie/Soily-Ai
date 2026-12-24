import fs from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const dataDir = process.env.SOILY_DATA_DIR || path.resolve(process.cwd(), ".soily-data");
const backupRoot = process.env.SOILY_BACKUP_DIR || path.resolve(process.cwd(), "backups");
const targetDir = path.join(backupRoot, `soily-backup-${stamp}`);
const targetDataDir = path.join(targetDir, "soily-data");

fs.mkdirSync(targetDataDir, { recursive: true });

const dbFile = path.join(dataDir, "soily.db");
if (fs.existsSync(dbFile)) {
  const srcDb = new DatabaseSync(dbFile, { readOnly: true });
  try {
    // Checkpoint WAL / copy consistent SQLite snapshot via VACUUM INTO
    const destDbFile = path.join(targetDataDir, "soily.db");
    srcDb.exec(`VACUUM INTO '${destDbFile.replace(/'/g, "''")}'`);
  } finally {
    srcDb.close();
  }
  const mediaDir = path.join(dataDir, "private-media");
  if (fs.existsSync(mediaDir)) {
    fs.cpSync(mediaDir, path.join(targetDataDir, "private-media"), { recursive: true });
  }
  console.log(`[backup] Backed up local SQLite database & media to ${targetDir}`);
} else if (fs.existsSync(dataDir)) {
  fs.cpSync(dataDir, targetDataDir, { recursive: true });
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
  database: "sqlite",
  rules_path: rulesSrc,
};
fs.writeFileSync(path.join(targetDir, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(`[backup] Backup manifest written to ${path.join(targetDir, "manifest.json")}`);
