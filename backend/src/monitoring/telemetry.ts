import { captureError, getRecentErrors } from "./error-tracker";
import { getUsageCapsStatus } from "../limits/usage-caps";
import { runSafeJobWithRetry } from "../jobs/retry-runner";

export type ProviderCategory =
  | "soil"
  | "speech"
  | "llm"
  | "vision"
  | "weather"
  | "satellite"
  | "messaging";

interface ProviderBucket {
  category: ProviderCategory;
  provider: string;
  calls: number;
  failures: number;
  consecutiveFailures: number;
  disabledUntilMs: number;
  latenciesMs: number[];
  lastError: string | null;
  lastStatus: "healthy" | "degraded" | "down";
  lastCalledAt: string | null;
}

const REDACT_KEYS = /password|token|secret|api_?key|authorization|cookie/i;

export function redactSensitiveFields(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (REDACT_KEYS.test(k)) {
      out[k] = "[REDACTED]";
    } else if (v && typeof v === "object" && !Array.isArray(v)) {
      out[k] = redactSensitiveFields(v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function logStructured(
  level: "info" | "warn" | "error",
  event: string,
  fields: Record<string, unknown> = {}
): void {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    env: process.env.SOILY_ENV || process.env.NODE_ENV || "development",
    event,
    ...redactSensitiveFields(fields),
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

const providerMetrics = new Map<string, ProviderBucket>();
const teamAlerts: Array<{ ts: string; severity: "warn" | "critical"; title: string; detail: string }> =
  [];

export function emitTeamAlert(
  severity: "warn" | "critical",
  title: string,
  detail: string
): void {
  teamAlerts.unshift({ ts: new Date().toISOString(), severity, title, detail });
  if (teamAlerts.length > 50) teamAlerts.length = 50;
  captureError(`[ALERT:${severity}] ${title} - ${detail}`, {
    source: "server",
    meta: { severity, title },
  });
}

export function recordProviderMetric(params: {
  category: ProviderCategory;
  provider: string;
  durationMs: number;
  ok: boolean;
  errorMessage?: string;
}): void {
  const key = `${params.category}:${params.provider}`;
  let bucket = providerMetrics.get(key);
  if (!bucket) {
    bucket = {
      category: params.category,
      provider: params.provider,
      calls: 0,
      failures: 0,
      consecutiveFailures: 0,
      disabledUntilMs: 0,
      latenciesMs: [],
      lastError: null,
      lastStatus: "healthy",
      lastCalledAt: null,
    };
    providerMetrics.set(key, bucket);
  }

  bucket.calls += 1;
  bucket.lastCalledAt = new Date().toISOString();
  bucket.latenciesMs.push(Math.max(0, Math.round(params.durationMs)));
  if (bucket.latenciesMs.length > 100) bucket.latenciesMs.shift();

  if (params.ok) {
    bucket.consecutiveFailures = 0;
    bucket.disabledUntilMs = 0;
    bucket.lastStatus = "healthy";
  } else {
    bucket.failures += 1;
    bucket.consecutiveFailures += 1;
    bucket.lastError = params.errorMessage || "Unknown error";
    bucket.lastStatus = bucket.consecutiveFailures >= 3 ? "down" : "degraded";
    if (bucket.consecutiveFailures >= 3) {
      const cooldownMs = Number(process.env.PROVIDER_CIRCUIT_COOLDOWN_MS || 5 * 60_000);
      bucket.disabledUntilMs = Date.now() + (Number.isFinite(cooldownMs) && cooldownMs > 0 ? cooldownMs : 300_000);
    }
    if (bucket.consecutiveFailures === 3) {
      emitTeamAlert(
        "critical",
        `Provider ${key} down`,
        `3 consecutive failures: ${bucket.lastError}`
      );
    }
  }
}

export async function withProviderResilience<T>(params: {
  category: ProviderCategory;
  provider: string;
  fn: () => Promise<T>;
  fallbackFn?: (err: unknown) => Promise<T> | T;
  retries?: number;
}): Promise<T> {
  const key = `${params.category}:${params.provider}`;
  const existingBucket = providerMetrics.get(key);
  if (existingBucket && existingBucket.disabledUntilMs > Date.now()) {
    const circuitErr = `Provider ${key} temporarily disabled after repeated failures (${existingBucket.lastError || "circuit open"})`;
    if (params.fallbackFn) {
      logStructured("warn", "provider.circuit_open_fallback", {
        category: params.category,
        provider: params.provider,
      });
      return await params.fallbackFn(new Error(circuitErr));
    }
    throw new Error(circuitErr);
  }

  const start = Date.now();
  const attempts = Math.max(1, (params.retries ?? 1) + 1);
  const run = await runSafeJobWithRetry(
    `provider.${params.category}.${params.provider}`,
    params.fn,
    { maxAttempts: attempts, baseDelayMs: 15 }
  );
  const elapsed = Date.now() - start;

  if (run.ok && run.result !== undefined) {
    recordProviderMetric({
      category: params.category,
      provider: params.provider,
      durationMs: elapsed,
      ok: true,
    });
    return run.result;
  }

  const errMsg = run.error || "Provider call failed";
  recordProviderMetric({
    category: params.category,
    provider: params.provider,
    durationMs: elapsed,
    ok: false,
    errorMessage: errMsg,
  });

  if (params.fallbackFn) {
    logStructured("warn", "provider.graceful_fallback", {
      category: params.category,
      provider: params.provider,
      error: errMsg,
    });
    return await params.fallbackFn(new Error(errMsg));
  }
  throw new Error(errMsg);
}

function percentile95(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  return sorted[idx];
}

export function getProviderTelemetryReport() {
  return Array.from(providerMetrics.values()).map((b) => {
    const avg =
      b.latenciesMs.length > 0
        ? Math.round(b.latenciesMs.reduce((s, v) => s + v, 0) / b.latenciesMs.length)
        : 0;
    const p95 = percentile95(b.latenciesMs);
    const failureRate = b.calls > 0 ? Math.round((b.failures / b.calls) * 1000) / 10 : 0;
    return {
      category: b.category,
      provider: b.provider,
      calls: b.calls,
      failures: b.failures,
      failure_rate_pct: failureRate,
      avg_latency_ms: avg,
      p95_latency_ms: p95,
      status: b.lastStatus,
      last_error: b.lastError,
      last_called_at: b.lastCalledAt,
    };
  });
}

export function getTeamAlerts() {
  return [...teamAlerts];
}

export function getOpsDashboardSnapshot() {
  return {
    ok: true,
    checked_at: new Date().toISOString(),
    uptime_sec: Math.round(process.uptime()),
    env: process.env.SOILY_ENV || process.env.NODE_ENV || "development",
    providers: getProviderTelemetryReport(),
    usage_and_budgets: getUsageCapsStatus(),
    alerts: getTeamAlerts(),
    recent_errors: getRecentErrors().slice(0, 15),
  };
}

export function resetTelemetryForTest(): void {
  providerMetrics.clear();
  teamAlerts.length = 0;
}
