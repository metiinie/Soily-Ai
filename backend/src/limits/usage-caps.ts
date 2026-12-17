export type QuotaKind = "speech" | "llm";

interface DailyCounter {
  day: string;
  global: number;
  byUser: Map<string, number>;
}

const counters: Record<QuotaKind, DailyCounter> = {
  speech: { day: "", global: 0, byUser: new Map() },
  llm: { day: "", global: 0, byUser: new Map() },
};

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function readPositiveInt(envVal: string | undefined, fallback: number): number {
  if (!envVal) return fallback;
  const parsed = Number(envVal);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return Math.floor(parsed);
}

export function getCapLimits() {
  return {
    speechPerUserDay: readPositiveInt(process.env.MAX_SPEECH_CALLS_PER_USER_DAY, 50),
    speechGlobalDay: readPositiveInt(process.env.MAX_SPEECH_CALLS_GLOBAL_DAY, 500),
    llmPerUserDay: readPositiveInt(process.env.MAX_LLM_CALLS_PER_USER_DAY, 40),
    llmGlobalDay: readPositiveInt(process.env.MAX_LLM_CALLS_GLOBAL_DAY, 400),
    maxAudioBytes: readPositiveInt(process.env.MAX_AUDIO_BYTES, 2 * 1024 * 1024),
  };
}

function syncDay(kind: QuotaKind, day: string): DailyCounter {
  const bucket = counters[kind];
  if (bucket.day !== day) {
    bucket.day = day;
    bucket.global = 0;
    bucket.byUser.clear();
  }
  return bucket;
}

export function checkAndConsumeQuota(
  kind: QuotaKind,
  userId: string
):
  | { allowed: true; remainingUser: number; remainingGlobal: number }
  | { allowed: false; scope: "user" | "global"; limit: number; error: string } {
  const limits = getCapLimits();
  const userCap = kind === "speech" ? limits.speechPerUserDay : limits.llmPerUserDay;
  const globalCap = kind === "speech" ? limits.speechGlobalDay : limits.llmGlobalDay;
  const bucket = syncDay(kind, todayUtc());

  const userCount = bucket.byUser.get(userId) ?? 0;
  if (bucket.global >= globalCap) {
    return {
      allowed: false,
      scope: "global",
      limit: globalCap,
      error: `Daily ${kind} spending cap reached (${globalCap}/day). Please try again tomorrow.`,
    };
  }
  if (userCount >= userCap) {
    return {
      allowed: false,
      scope: "user",
      limit: userCap,
      error: `Daily ${kind} limit reached for this account (${userCap}/day).`,
    };
  }

  bucket.global += 1;
  bucket.byUser.set(userId, userCount + 1);
  return {
    allowed: true,
    remainingUser: Math.max(0, userCap - (userCount + 1)),
    remainingGlobal: Math.max(0, globalCap - bucket.global),
  };
}

export function getUsageCapsStatus() {
  const day = todayUtc();
  const speechBucket = syncDay("speech", day);
  const llmBucket = syncDay("llm", day);
  const limits = getCapLimits();
  return {
    day,
    limits,
    usage: {
      speechGlobalToday: speechBucket.global,
      llmGlobalToday: llmBucket.global,
    },
  };
}

export function resetUsageCapsForTest(): void {
  counters.speech = { day: "", global: 0, byUser: new Map() };
  counters.llm = { day: "", global: 0, byUser: new Map() };
}
