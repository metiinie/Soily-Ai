import {
  consumeDailyQuotaTransactional,
  getDailyGlobalUsage,
  resetDailyUsageForTest,
} from "../data/sqlite-repo";

export type QuotaKind = "speech" | "llm" | "sms" | "ivr_minutes";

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
  const res = consumeDailyQuotaTransactional({
    day: todayUtc(),
    kind,
    userId,
    delta: Math.max(0, amount),
    userCap,
    globalCap,
  });

  if (!res.allowed) {
    return {
      allowed: false,
      scope: res.scope,
      limit: res.limit,
      error:
        res.scope === "global"
          ? `Daily ${kind} spending cap reached (${res.limit}/day). Please try again tomorrow.`
          : `Daily ${kind} limit reached for this account (${res.limit}/day).`,
    };
  }

  return res;
}

export function getUsageCapsStatus() {
  const day = todayUtc();
  const limits = getCapLimits();
  const usageCounts = getDailyGlobalUsage(day);

  const estimatedSpendEtb =
    Math.round(
      (usageCounts.speech * limits.costPerSpeechEtb +
        usageCounts.llm * limits.costPerLlmEtb +
        usageCounts.sms * limits.costPerSmsEtb +
        usageCounts.ivr_minutes * limits.costPerIvrMinuteEtb) *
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
      speechGlobalToday: usageCounts.speech,
      llmGlobalToday: usageCounts.llm,
      smsGlobalToday: usageCounts.sms,
      ivrMinutesGlobalToday: usageCounts.ivr_minutes,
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
  resetDailyUsageForTest();
}
