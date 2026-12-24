import fs from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--from" && argv[i + 1]) out.from = argv[++i];
    else if (argv[i] === "--to" && argv[i + 1]) out.to = argv[++i];
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const backupRoot = process.env.SOILY_BACKUP_DIR || path.resolve(process.cwd(), "backups");
const targetDataDir = path.resolve(
  args.to || process.env.SOILY_DATA_DIR || path.resolve(process.cwd(), ".soily-data")
);

let sourceBackupDir = args.from ? path.resolve(args.from) : "";
if (!sourceBackupDir) {
  if (!fs.existsSync(backupRoot)) {
    console.error(`[restore] Backup root does not exist: ${backupRoot}`);
    process.exit(1);
  }
  const candidates = fs
    .readdirSync(backupRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name.startsWith("soily-backup-"))
    .map((d) => d.name)
    .sort()
    .reverse();
  if (candidates.length === 0) {
    console.error(`[restore] No soily-backup-* directories found in ${backupRoot}`);
    process.exit(1);
  }
  sourceBackupDir = path.join(backupRoot, candidates[0]);
}

const manifestPath = path.join(sourceBackupDir, "manifest.json");
const sourceDataDir = path.join(sourceBackupDir, "soily-data");
const sourceSqliteFile = path.join(sourceDataDir, "soily.db");
const sourceJsonFile = path.join(sourceDataDir, "db.json");

if (!fs.existsSync(manifestPath)) {
  console.error(`[restore] Missing manifest.json in ${sourceBackupDir}`);
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));
let counts = null;

if (fs.existsSync(sourceSqliteFile)) {
  const db = new DatabaseSync(sourceSqliteFile, { readOnly: true });
  try {
    const integrity = db.prepare("PRAGMA integrity_check").get();
    if (!integrity || integrity.integrity_check !== "ok") {
      console.error("[restore] Backup soily.db failed SQLite integrity_check.");
      process.exit(1);
    }
    const countOf = (table) =>
      Number(db.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get().cnt || 0);
    counts = {
      users: countOf("users"),
      farmers: countOf("farmers"),
      plots: countOf("plots"),
      harvest_records: countOf("harvest_records"),
      organizations: countOf("organizations"),
      consent_grants: countOf("consent_grants"),
      consent_audit_logs: countOf("consent_audit_logs"),
    };
  } finally {
    db.close();
  }
} else if (fs.existsSync(sourceJsonFile)) {
  const db = JSON.parse(fs.readFileSync(sourceJsonFile, "utf-8"));
  if (!Array.isArray(db.users) || !Array.isArray(db.plots) || !Array.isArray(db.farmers)) {
    console.error("[restore] Backup db.json failed schema integrity check.");
    process.exit(1);
  }
  counts = {
    users: db.users.length,
    farmers: db.farmers.length,
    plots: db.plots.length,
    harvest_records: Array.isArray(db.harvest_records) ? db.harvest_records.length : 0,
    organizations: Array.isArray(db.organizations) ? db.organizations.length : 0,
    consent_grants: Array.isArray(db.consent_grants) ? db.consent_grants.length : 0,
    consent_audit_logs: Array.isArray(db.consent_audit_logs) ? db.consent_audit_logs.length : 0,
  };
} else {
  console.error(`[restore] Missing soily-data/soily.db in ${sourceBackupDir}`);
  process.exit(1);
}

fs.mkdirSync(targetDataDir, { recursive: true });
fs.cpSync(sourceDataDir, targetDataDir, { recursive: true, force: true });

console.log(
  JSON.stringify({
    event: "backup.restored",
    sourceBackupDir,
    targetDataDir,
    backupCreatedAt: manifest.created_at,
    counts,
  })
);
