import fs from "fs";
import path from "path";

const ROOT = process.cwd();
const IGNORE_DIRS = new Set([
  "node_modules",
  ".git",
  ".next",
  "dist",
  ".soily-data",
  "backups",
  "test-results",
  "playwright-report",
]);

const CHECK_EXTS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".json",
  ".yml",
  ".yaml",
  ".sql",
  ".md",
  ".env",
]);

const PATTERNS = [
  { name: "Private Key Block", regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
  { name: "AWS Access Key ID", regex: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: "OpenAI-style Secret Key", regex: /\bsk-[A-Za-z0-9_-]{24,}\b/g },
  { name: "Google API Key", regex: /\bAIza[0-9A-Za-z_-]{30,}\b/g },
  { name: "Telegram Bot Token", regex: /\b\d{8,10}:AA[A-Za-z0-9_-]{30,}\b/g },
  { name: "Hardcoded JWT / Service Key", regex: /\beyJhbGciOi[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b/g },
];

const findings = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    if (entry.name.startsWith(".env") && entry.name.endsWith(".example")) {
      // Fall through: we still scan .example templates to ensure no real secrets slipped in!
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (!CHECK_EXTS.has(ext) && !entry.name.startsWith(".env")) continue;
      if (full.endsWith(path.join("scripts", "secret-scan.mjs"))) continue;
      const content = fs.readFileSync(full, "utf-8");
      for (const pat of PATTERNS) {
        pat.regex.lastIndex = 0;
        if (pat.regex.test(content)) {
          findings.push({ file: path.relative(ROOT, full), pattern: pat.name });
        }
      }
    }
  }
}

walk(ROOT);

if (findings.length > 0) {
  console.error("[secret-scan] HIGH FINDING — potential committed secrets detected:");
  for (const f of findings) {
    console.error(`  - ${f.file}: ${f.pattern}`);
  }
  process.exit(1);
}

console.log("[secret-scan] Passed cleanly: 0 high-risk secrets detected.");
