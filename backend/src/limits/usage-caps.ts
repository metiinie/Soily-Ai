export type QuotaKind = "speech" | "llm" | "sms" | "ivr_minutes";

interface DailyCounter {
  day: string;
  global: number;
  byUser: Map<string, number>;
}

const counters: Record<QuotaKind, DailyCounter> = {
  speech: { day: "", global: 0, byUser: new Map() },
  llm: { day: "", global: 0, byUser: new Map() },
  sms: { day: "", global: 0, byUser: new Map() },
  ivr_minutes: { day: "", global: 0, byUser: new Map() },
};

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function readPositiveNumber(envVal: string | undefined, fallback: number): number {
  if (!envVal) return fallback;
  const parsed = Number(envVal);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return parsed;
}

function readPositiveInt(envVal: string | undefined, fallback: number): number {
  return Math.floor(readPositiveNumber(envVal, fallback));
}

export function getCapLimits() {
  return {
    speechPerUserDay: readPositiveInt(process.env.MAX_SPEECH_CALLS_PER_USER_DAY, 50),
    speechGlobalDay: readPositiveInt(process.env.MAX_SPEECH_CALLS_GLOBAL_DAY, 500),
    llmPerUserDay: readPositiveInt(process.env.MAX_LLM_CALLS_PER_USER_DAY, 40),
    llmGlobalDay: readPositiveInt(process.env.MAX_LLM_CALLS_GLOBAL_DAY, 400),
    smsPerUserDay: readPositiveInt(process.env.MAX_SMS_PER_USER_DAY, 20),
    smsGlobalDay: readPositiveInt(process.env.MAX_SMS_GLOBAL_DAY, 200),
    ivrMinutesPerUserDay: readPositiveNumber(process.env.MAX_IVR_MINUTES_PER_USER_DAY, 15),
    ivrMinutesGlobalDay: readPositiveNumber(process.env.MAX_IVR_MINUTES_GLOBAL_DAY, 120),
    maxAudioBytes: readPositiveInt(process.env.MAX_AUDIO_BYTES, 2 * 1024 * 1024),
    costPerSpeechEtb: readPositiveNumber(process.env.COST_PER_SPEECH_ETB, 0.5),
    costPerSmsEtb: readPositiveNumber(process.env.COST_PER_SMS_ETB, 1.2),
    costPerIvrMinuteEtb: readPositiveNumber(process.env.COST_PER_IVR_MIN_ETB, 2.5),
    costPerLlmEtb: readPositiveNumber(process.env.COST_PER_LLM_ETB, 0.3),
    dailyCostBudgetEtb: readPositiveNumber(process.env.DAILY_COST_BUDGET_ETB, 1000),
    monthlyCostBudgetEtb: readPositiveNumber(process.env.MONTHLY_COST_BUDGET_ETB, 20000),
    costAlertThresholdPct: readPositiveNumber(process.env.COST_ALERT_THRESHOLD_PCT, 80),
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

function getCapsForKind(kind: QuotaKind, limits: ReturnType<typeof getCapLimits>) {
  if (kind === "speech") {
    return { userCap: limits.speechPerUserDay, globalCap: limits.speechGlobalDay };
  }
  if (kind === "llm") {
    return { userCap: limits.llmPerUserDay, globalCap: limits.llmGlobalDay };
  }
  if (kind === "sms") {
    return { userCap: limits.smsPerUserDay, globalCap: limits.smsGlobalDay };
  }
  return { userCap: limits.ivrMinutesPerUserDay, globalCap: limits.ivrMinutesGlobalDay };
}

export function checkAndConsumeQuota(
  kind: QuotaKind,
  userId: string,
  amount = 1
):
  | { allowed: true; remainingUser: number; remainingGlobal: number }
  | { allowed: false; scope: "user" | "global"; limit: number; error: string } {
  const limits = getCapLimits();
  const { userCap, globalCap } = getCapsForKind(kind, limits);
  const bucket = syncDay(kind, todayUtc());
  const delta = Math.max(0, amount);

  const userCount = bucket.byUser.get(userId) ?? 0;
  if (bucket.global + delta > globalCap) {
    return {
      allowed: false,
      scope: "global",
      limit: globalCap,
      error: `Daily ${kind} spending cap reached (${globalCap}/day). Please try again tomorrow.`,
    };
  }
  if (userCount + delta > userCap) {
    return {
      allowed: false,
      scope: "user",
      limit: userCap,
      error: `Daily ${kind} limit reached for this account (${userCap}/day).`,
    };
  }

  bucket.global = Math.round((bucket.global + delta) * 100) / 100;
  bucket.byUser.set(userId, Math.round((userCount + delta) * 100) / 100);
  return {
    allowed: true,
    remainingUser: Math.max(0, Math.round((userCap - (userCount + delta)) * 100) / 100),
    remainingGlobal: Math.max(0, Math.round((globalCap - bucket.global) * 100) / 100),
  };
}

export function getUsageCapsStatus() {
  const day = todayUtc();
  const speechBucket = syncDay("speech", day);
  const llmBucket = syncDay("llm", day);
  const smsBucket = syncDay("sms", day);
  const ivrBucket = syncDay("ivr_minutes", day);
  const limits = getCapLimits();

  const estimatedSpendEtb =
    Math.round(
      (speechBucket.global * limits.costPerSpeechEtb +
        llmBucket.global * limits.costPerLlmEtb +
        smsBucket.global * limits.costPerSmsEtb +
        ivrBucket.global * limits.costPerIvrMinuteEtb) *
        100
    ) / 100;

  const dailyPct =
    limits.dailyCostBudgetEtb > 0
      ? Math.round((estimatedSpendEtb / limits.dailyCostBudgetEtb) * 1000) / 10
      : 0;

  return {
    day,
    limits,
    usage: {
      speechGlobalToday: speechBucket.global,
      llmGlobalToday: llmBucket.global,
      smsGlobalToday: smsBucket.global,
      ivrMinutesGlobalToday: ivrBucket.global,
      estimatedSpendEtb,
    },
    costBudgets: {
      dailyBudgetEtb: limits.dailyCostBudgetEtb,
      monthlyBudgetEtb: limits.monthlyCostBudgetEtb,
      dailyUtilizationPct: dailyPct,
      alertThresholdPct: limits.costAlertThresholdPct,
      overAlertThreshold: dailyPct >= limits.costAlertThresholdPct,
      overDailyBudget: limits.dailyCostBudgetEtb > 0 && estimatedSpendEtb > limits.dailyCostBudgetEtb,
    },
  };
}

export function resetUsageCapsForTest(): void {
  counters.speech = { day: "", global: 0, byUser: new Map() };
  counters.llm = { day: "", global: 0, byUser: new Map() };
  counters.sms = { day: "", global: 0, byUser: new Map() };
  counters.ivr_minutes = { day: "", global: 0, byUser: new Map() };
}
