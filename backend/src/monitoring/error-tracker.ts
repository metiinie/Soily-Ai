export interface TrackedErrorRecord {
  ts: string;
  source: "server" | "client";
  env: string;
  message: string;
  route?: string;
  stack?: string;
  meta?: Record<string, unknown>;
}

const MAX_BUFFER = 50;
const recentErrors: TrackedErrorRecord[] = [];

function getEnvironmentName(): string {
  return process.env.SOILY_ENV || process.env.NODE_ENV || "development";
}

function pushRecord(rec: TrackedErrorRecord): void {
  recentErrors.unshift(rec);
  if (recentErrors.length > MAX_BUFFER) {
    recentErrors.length = MAX_BUFFER;
  }
}

async function notifyWebhook(rec: TrackedErrorRecord): Promise<void> {
  const webhookUrl = process.env.ERROR_WEBHOOK_URL;
  if (!webhookUrl) return;
  try {
    await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(rec),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    // Never throw from error reporting
  }
}

export function captureError(
  err: unknown,
  opts: { source?: "server" | "client"; route?: string; meta?: Record<string, unknown> } = {}
): TrackedErrorRecord {
  const message = err instanceof Error ? err.message : String(err);
  const stack = err instanceof Error ? err.stack : undefined;
  const rec: TrackedErrorRecord = {
    ts: new Date().toISOString(),
    source: opts.source || "server",
    env: getEnvironmentName(),
    message: message.slice(0, 500),
    ...(opts.route ? { route: opts.route } : {}),
    ...(stack ? { stack: stack.slice(0, 1200) } : {}),
    ...(opts.meta ? { meta: opts.meta } : {}),
  };

  pushRecord(rec);
  console.error(JSON.stringify({ level: "error", ...rec }));
  void notifyWebhook(rec);
  return rec;
}

export function getRecentErrors(): TrackedErrorRecord[] {
  return [...recentErrors];
}
