export interface SafeJobResult<T> {
  ok: boolean;
  attempts: number;
  result?: T;
  error?: string;
}

/**
 * Safely runs an asynchronous job or provider request with bounded exponential backoff retries.
 * Never throws unhandled rejections; returns structured status so callers can degrade gracefully.
 */
export async function runSafeJobWithRetry<T>(
  jobName: string,
  fn: () => Promise<T>,
  options: { maxAttempts?: number; baseDelayMs?: number } = {}
): Promise<SafeJobResult<T>> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 3);
  const baseDelayMs = Math.max(1, options.baseDelayMs ?? 20);

  let lastError = "";
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const result = await fn();
      return { ok: true, attempts: attempt, result };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (attempt < maxAttempts) {
        const delayMs = baseDelayMs * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  console.warn(
    JSON.stringify({
      ts: new Date().toISOString(),
      level: "warn",
      event: "job.retry_exhausted",
      job: jobName,
      attempts: maxAttempts,
      error: lastError.slice(0, 400),
    })
  );
  return { ok: false, attempts: maxAttempts, error: lastError };
}
