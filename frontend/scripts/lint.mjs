import fs from "fs";
import path from "path";
import { spawnSync } from "child_process";

const frontendDir = process.cwd();
const srcDir = path.join(frontendDir, "src");

// 1. Run local eslint if installed
const localEslint = path.join(
  frontendDir,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "eslint.cmd" : "eslint"
);
if (fs.existsSync(localEslint)) {
  const res = spawnSync(localEslint, ["src"], { cwd: frontendDir, stdio: "inherit" });
  if (res.status !== 0) process.exit(res.status ?? 1);
}

// 2. Strict TypeScript check (unused locals/params & type safety)
const tscBin = path.join(frontendDir, "node_modules", "typescript", "bin", "tsc");
const tscRes = spawnSync(
  process.execPath,
  [tscBin, "--noEmit", "--noUnusedLocals", "--noUnusedParameters"],
  { cwd: frontendDir, stdio: "inherit" }
);
if (tscRes.status !== 0) process.exit(tscRes.status ?? 1);

// 3. Static security & i18n checks across frontend/src
const forbiddenPatterns = [
  { name: "dangerouslySetInnerHTML", regex: /dangerouslySetInnerHTML/ },
  { name: "eval()", regex: /\beval\s*\(/ },
  {
    name: "Server-only secret leaked in frontend",
    regex: /\b(ADDIS_API_KEY|ISDA_PASSWORD|OPENAI_API_KEY|GEMINI_API_KEY|TELEGRAM_BOT_TOKEN|SOILY_SESSION_SECRET)\b/,
  },
];

const violations = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.isFile() && /\.(ts|tsx|js|mjs)$/.test(entry.name)) {
      const content = fs.readFileSync(full, "utf-8");
      for (const pat of forbiddenPatterns) {
        if (pat.regex.test(content)) {
          violations.push(`${path.relative(frontendDir, full)}: ${pat.name}`);
        }
      }
    }
  }
}
walk(srcDir);

// 4. Verify all configured i18n JSON files parse cleanly
const i18nDir = path.join(srcDir, "i18n");
for (const file of fs.readdirSync(i18nDir)) {
  if (!file.endsWith(".json")) continue;
  JSON.parse(fs.readFileSync(path.join(i18nDir, file), "utf-8"));
}

if (violations.length > 0) {
  console.error("[lint] Violations found:\n" + violations.map((v) => `  - ${v}`).join("\n"));
  process.exit(1);
}

console.log("[lint] Passed cleanly (strict TypeScript, security, and i18n checks).");
