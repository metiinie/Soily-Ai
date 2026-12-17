"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Activity, AlertTriangle, ArrowLeft, RefreshCw, Shield, Wallet } from "lucide-react";
import { useApp } from "@/components/AppContext";

interface ProviderMetricRow {
  category: string;
  provider: string;
  calls: number;
  failures: number;
  failure_rate_pct: number;
  avg_latency_ms: number;
  p95_latency_ms: number;
  status: "healthy" | "degraded" | "down";
  last_error: string | null;
  last_called_at: string | null;
}

interface OpsStatusPayload {
  ok: boolean;
  checked_at: string;
  uptime_sec: number;
  env: string;
  providers: ProviderMetricRow[];
  usage_and_budgets: {
    day: string;
    usage: {
      speechGlobalToday: number;
      llmGlobalToday: number;
      smsGlobalToday: number;
      ivrMinutesGlobalToday: number;
      estimatedSpendEtb: number;
    };
    costBudgets: {
      dailyBudgetEtb: number;
      monthlyBudgetEtb: number;
      dailyUtilizationPct: number;
      alertThresholdPct: number;
      overAlertThreshold: boolean;
      overDailyBudget: boolean;
    };
  };
  alerts: Array<{ ts: string; severity: "warn" | "critical"; title: string; detail: string }>;
  recent_errors: Array<{ ts: string; source: string; message: string; route?: string }>;
  rateLimiter: {
    activeBuckets: number;
    totalBlocked: number;
    generalLimitPerMin: number;
    sensitiveLimitPerMin: number;
  };
  supportedLanguages: Array<{ code: string; label: string; name: string; nativeName: string }>;
}

export default function OpsDashboardPage() {
  const { dict } = useApp();
  const router = useRouter();
  const [data, setData] = useState<OpsStatusPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/ops/status", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (res.status === 403) {
        router.replace("/partner");
        return;
      }
      if (res.ok) {
        setData((await res.json()) as OpsStatusPayload);
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-4 pb-8">
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center gap-1 text-sm font-bold text-emerald-900"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{dict.app.back}</span>
        </Link>
        <div className="flex items-center gap-2">
          <Link
            href="/admin/spend"
            className="inline-flex min-h-[40px] items-center rounded-xl border border-stone-300 bg-white px-3 text-xs font-bold text-stone-800"
          >
            {dict.channels.adminSpendLink}
          </Link>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-stone-300 bg-white px-3 text-xs font-bold text-stone-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>{dict.app.retry}</span>
          </button>
        </div>
      </div>

      <section className="rounded-2xl border border-stone-200 bg-white p-4 space-y-3 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-emerald-800" />
            <h1 className="text-lg font-extrabold text-stone-900">{dict.ops.title}</h1>
          </div>
          {data && (
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-900">
              {data.env} · {data.uptime_sec}s up
            </span>
          )}
        </div>

        {data && (
          <div className="space-y-4 text-xs">
            {/* Cost Budgets */}
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 space-y-1.5">
              <div className="flex items-center justify-between font-bold text-stone-900">
                <span className="flex items-center gap-1.5">
                  <Wallet className="h-4 w-4 text-emerald-700" />
                  {dict.ops.costBudgetTitle}
                </span>
                <span
                  className={
                    data.usage_and_budgets.costBudgets.overAlertThreshold
                      ? "text-rose-700"
                      : "text-emerald-800"
                  }
                >
                  {data.usage_and_budgets.usage.estimatedSpendEtb} /{" "}
                  {data.usage_and_budgets.costBudgets.dailyBudgetEtb} ETB (
                  {data.usage_and_budgets.costBudgets.dailyUtilizationPct}%)
                </span>
              </div>
              <p className="text-[11px] text-stone-600">
                Monthly budget: {data.usage_and_budgets.costBudgets.monthlyBudgetEtb} ETB · Alert
                threshold: {data.usage_and_budgets.costBudgets.alertThresholdPct}%
              </p>
            </div>

            {/* Provider Latency & Failures */}
            <div className="space-y-2">
              <h2 className="text-xs font-extrabold uppercase tracking-wide text-stone-600">
                {dict.ops.providersTitle}
              </h2>
              {data.providers.length === 0 ? (
                <p className="text-stone-500">{dict.ops.noCallsYet}</p>
              ) : (
                <div className="space-y-1.5">
                  {data.providers.map((p) => (
                    <div
                      key={`${p.category}:${p.provider}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2"
                    >
                      <div>
                        <p className="font-bold text-stone-900">
                          {p.category} · {p.provider}
                        </p>
                        <p className="text-[11px] text-stone-600">
                          Calls: {p.calls} · Failures: {p.failures} ({p.failure_rate_pct}%) · Avg:{" "}
                          {p.avg_latency_ms}ms · p95: {p.p95_latency_ms}ms
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          p.status === "healthy"
                            ? "bg-emerald-100 text-emerald-900"
                            : p.status === "degraded"
                              ? "bg-amber-100 text-amber-900"
                              : "bg-rose-100 text-rose-900"
                        }`}
                      >
                        {p.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Security Rate Limiter & Languages */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 space-y-1">
                <p className="flex items-center gap-1.5 font-bold text-stone-900">
                  <Shield className="h-4 w-4 text-emerald-700" />
                  {dict.ops.rateLimiterTitle}
                </p>
                <p className="text-[11px] text-stone-600">
                  General: {data.rateLimiter.generalLimitPerMin}/min · Auth/Share:{" "}
                  {data.rateLimiter.sensitiveLimitPerMin}/min · Blocked:{" "}
                  {data.rateLimiter.totalBlocked}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 space-y-1">
                <p className="font-bold text-stone-900">{dict.ops.languagesTitle}</p>
                <p className="text-[11px] text-stone-600">
                  {data.supportedLanguages.map((l) => `${l.code} (${l.name})`).join(", ")}
                </p>
              </div>
            </div>

            {/* Team Alerts */}
            <div className="space-y-1.5">
              <h2 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-stone-600">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
                {dict.ops.alertsTitle}
              </h2>
              {data.alerts.length === 0 ? (
                <p className="text-stone-500">{dict.ops.noAlerts}</p>
              ) : (
                data.alerts.map((a, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px]"
                  >
                    <p className="font-bold text-rose-900">
                      [{a.severity.toUpperCase()}] {a.title}
                    </p>
                    <p className="text-rose-800">{a.detail}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
