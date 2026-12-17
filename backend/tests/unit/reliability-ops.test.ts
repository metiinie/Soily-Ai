import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runSafeJobWithRetry } from "../../src/jobs/retry-runner";
import {
  createLanguageSchema,
  isSupportedLanguage,
  loadLanguagesRegistry,
} from "../../src/i18n/languages";
import { resetUsageCapsForTest, checkAndConsumeQuota, getUsageCapsStatus } from "../../src/limits/usage-caps";
import {
  getOpsDashboardSnapshot,
  getProviderTelemetryReport,
  getTeamAlerts,
  redactSensitiveFields,
  resetTelemetryForTest,
  withProviderResilience,
} from "../../src/monitoring/telemetry";
import { handleApiRequest } from "../../src/router";
import { resetRateLimiterForTest } from "../../src/security/rate-limiter";

describe("Phase 7 Reliability, Monitoring, Security, Cost Budgets & Config Languages", () => {
  const origEnv = { ...process.env };
  let tmpDir = "";

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-ops-"));
    process.env.SOILY_DATA_DIR = tmpDir;
  });

  beforeEach(() => {
    resetTelemetryForTest();
    resetUsageCapsForTest();
    resetRateLimiterForTest();
    process.env.RATE_LIMIT_DISABLED = "true";
  });

  afterAll(async () => {
    process.env = { ...origEnv };
    if (tmpDir) await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("retries transient jobs safely, falls back gracefully when a provider is down, and emits team alerts", async () => {
    let attempts = 0;
    const retried = await runSafeJobWithRetry(
      "test-watch-job",
      async () => {
        attempts += 1;
        if (attempts < 2) throw new Error("Transient 503");
        return "recovered";
      },
      { maxAttempts: 3, baseDelayMs: 5 }
    );
    expect(retried.ok).toBe(true);
    expect(retried.attempts).toBe(2);
    expect(retried.result).toBe("recovered");

    // Simulate primary provider down 3 consecutive times -> graceful fallback + critical team alert
    for (let i = 0; i < 3; i++) {
      const val = await withProviderResilience({
        category: "llm",
        provider: "unstable-live-llm",
        retries: 0,
        fn: async () => {
          throw new Error("Connection reset by peer");
        },
        fallbackFn: async () => "graceful-mock-answer",
      });
      expect(val).toBe("graceful-mock-answer");
    }

    const telemetry = getProviderTelemetryReport();
    const bucket = telemetry.find((t) => t.provider === "unstable-live-llm");
    expect(bucket?.failures).toBe(3);
    expect(bucket?.failure_rate_pct).toBe(100);
    expect(bucket?.status).toBe("down");

    const alerts = getTeamAlerts();
    expect(alerts.some((a) => a.severity === "critical" && a.title.includes("unstable-live-llm"))).toBe(
      true
    );

    // Structured log redaction strips secret keys
    const redacted = redactSensitiveFields({
      apiKey: "secret-123",
      nested: { password: "pw", safe: "ok" },
    });
    expect(redacted.apiKey).toBe("[REDACTED]");
    expect((redacted.nested as Record<string, string>).password).toBe("[REDACTED]");
    expect((redacted.nested as Record<string, string>).safe).toBe("ok");
  });

  it("tracks cost budgets, exposes /api/ops/status with security headers, and enforces rate limiting", async () => {
    process.env.DAILY_COST_BUDGET_ETB = "5";
    for (let i = 0; i < 8; i++) {
      checkAndConsumeQuota("speech", "user-budget-1"); // 8 * 0.5 ETB = 4 ETB >= 80% of 5 ETB
    }
    const caps = getUsageCapsStatus();
    expect(caps.costBudgets.overAlertThreshold).toBe(true);
    expect(caps.costBudgets.dailyUtilizationPct).toBeGreaterThanOrEqual(80);

    const opsSnap = getOpsDashboardSnapshot();
    expect(opsSnap.ok).toBe(true);
    expect(opsSnap.usage_and_budgets.costBudgets.dailyBudgetEtb).toBe(5);

    // Rate limiting check when enabled
    process.env.RATE_LIMIT_DISABLED = "false";
    process.env.RATE_LIMIT_SENSITIVE_PER_MIN = "3";
    for (let i = 0; i < 3; i++) {
      const okRes = await handleApiRequest(
        new Request("http://127.0.0.1:4000/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-test-client": "rate-attacker" },
          body: JSON.stringify({ email: "farmer@soily.demo", password: "demo-password" }),
        })
      );
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(okRes.headers.get("X-Frame-Options")).toBe("DENY");
    }

    const blockedRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-test-client": "rate-attacker" },
        body: JSON.stringify({ email: "farmer@soily.demo", password: "demo-password" }),
      })
    );
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.headers.get("Retry-After")).toBeTruthy();
  });

  it("supports adding a new language (e.g. Tigrinya / Somali) via config/languages.json without code changes", async () => {
    const customConfig = path.join(tmpDir, "languages.json");
    await fs.writeFile(
      customConfig,
      JSON.stringify({
        defaultLanguage: "en",
        languages: [
          { code: "en", label: "EN", name: "English", nativeName: "English", rtl: false, speechSupported: true },
          { code: "am", label: "አማ", name: "Amharic", nativeName: "አማርኛ", rtl: false, speechSupported: true },
          { code: "om", label: "OM", name: "Afaan Oromo", nativeName: "Afaan Oromoo", rtl: false, speechSupported: true },
          { code: "ti", label: "ትግ", name: "Tigrinya", nativeName: "ትግርኛ", rtl: false, speechSupported: false },
          { code: "so", label: "SO", name: "Somali", nativeName: "Af-Soomaali", rtl: false, speechSupported: false },
        ],
      })
    );
    process.env.SOILY_LANGUAGES_PATH = customConfig;

    const reg = loadLanguagesRegistry();
    expect(reg.languages.map((l) => l.code)).toEqual(["en", "am", "om", "ti", "so"]);
    expect(isSupportedLanguage("ti")).toBe(true);
    expect(isSupportedLanguage("so")).toBe(true);
    expect(isSupportedLanguage("zz")).toBe(false);

    const schema = createLanguageSchema();
    expect(schema.safeParse("ti").success).toBe(true);
    expect(schema.safeParse("so").success).toBe(true);
    expect(schema.safeParse("zz").success).toBe(false);
  });
});
