interface RateBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateBucket>();
let totalBlocked = 0;

function readPositiveInt(val: string | undefined, fallback: number): number {
  if (!val) return fallback;
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

export function checkRateLimit(params: {
  key: string;
  isSensitiveAuthOrShare?: boolean;
  nowMs?: number;
}): { allowed: boolean; limit: number; remaining: number; retryAfterSec: number } {
  const now = params.nowMs ?? Date.now();
  const windowMs = 60_000;
  const limit = params.isSensitiveAuthOrShare
    ? readPositiveInt(process.env.RATE_LIMIT_SENSITIVE_PER_MIN, 45)
    : readPositiveInt(process.env.RATE_LIMIT_MAX_PER_MIN, 180);

  let bucket = buckets.get(params.key);
  if (!bucket) {
    bucket = { timestamps: [] };
    buckets.set(params.key, bucket);
  }

  bucket.timestamps = bucket.timestamps.filter((t) => now - t < windowMs);
  if (bucket.timestamps.length >= limit) {
    totalBlocked += 1;
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    return { allowed: false, limit, remaining: 0, retryAfterSec };
  }

  bucket.timestamps.push(now);
  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - bucket.timestamps.length),
    retryAfterSec: 0,
  };
}

export function getRateLimiterStats() {
  return {
    activeBuckets: buckets.size,
    totalBlocked,
    generalLimitPerMin: readPositiveInt(process.env.RATE_LIMIT_MAX_PER_MIN, 180),
    sensitiveLimitPerMin: readPositiveInt(process.env.RATE_LIMIT_SENSITIVE_PER_MIN, 45),
  };
}

export function resetRateLimiterForTest(): void {
  buckets.clear();
  totalBlocked = 0;
}
