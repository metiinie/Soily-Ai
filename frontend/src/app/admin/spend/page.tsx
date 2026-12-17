"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, BarChart3, MessageSquare, Mic, PhoneCall } from "lucide-react";
import { useApp } from "@/components/AppContext";
import type { ChannelLog } from "@/lib/types";

interface SpendData {
  day: string;
  limits: {
    speechGlobalDay: number;
    llmGlobalDay: number;
    smsGlobalDay: number;
    ivrMinutesGlobalDay: number;
  };
  usage: {
    speechGlobalToday: number;
    llmGlobalToday: number;
    smsGlobalToday: number;
    ivrMinutesGlobalToday: number;
    estimatedSpendEtb: number;
  };
  recentLogs: ChannelLog[];
}

export default function AdminSpendPage() {
  const { dict } = useApp();
  const router = useRouter();
  const [data, setData] = useState<SpendData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/admin/spend", { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (res.ok) setData((await res.json()) as SpendData);
      })
      .finally(() => setLoading(false));
  }, [router]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link
            href="/"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-stone-300 bg-white"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="text-lg font-extrabold text-stone-900">
              {dict.channels.adminSpendTitle}
            </h1>
            <p className="text-xs text-stone-600">{data?.day || ""}</p>
          </div>
        </div>
        <Link
          href="/ops"
          className="flex min-h-[40px] items-center rounded-xl border border-emerald-700 bg-white px-3 text-xs font-bold text-emerald-900"
        >
          {dict.ops.title}
        </Link>
      </div>

      {loading ? (
        <div className="rounded-2xl bg-white p-6 text-center text-sm text-stone-500">
          {dict.app.loading}
        </div>
      ) : data ? (
        <>
          <section
            data-testid="admin-spend-cards"
            className="grid grid-cols-2 gap-2.5 text-xs"
          >
            <div className="rounded-2xl border border-stone-200 bg-white p-3.5 space-y-1">
              <div className="flex items-center gap-1 font-bold text-stone-600">
                <Mic className="h-3.5 w-3.5 text-emerald-700" />
                <span>{dict.channels.speechCalls}</span>
              </div>
              <p className="text-base font-extrabold text-stone-900">
                {data.usage.speechGlobalToday} / {data.limits.speechGlobalDay}
              </p>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-3.5 space-y-1">
              <div className="flex items-center gap-1 font-bold text-stone-600">
                <BarChart3 className="h-3.5 w-3.5 text-emerald-700" />
                <span>{dict.channels.llmCalls}</span>
              </div>
              <p className="text-base font-extrabold text-stone-900">
                {data.usage.llmGlobalToday} / {data.limits.llmGlobalDay}
              </p>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-3.5 space-y-1">
              <div className="flex items-center gap-1 font-bold text-stone-600">
                <MessageSquare className="h-3.5 w-3.5 text-sky-700" />
                <span>{dict.channels.smsSent}</span>
              </div>
              <p className="text-base font-extrabold text-stone-900">
                {data.usage.smsGlobalToday} / {data.limits.smsGlobalDay}
              </p>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-3.5 space-y-1">
              <div className="flex items-center gap-1 font-bold text-stone-600">
                <PhoneCall className="h-3.5 w-3.5 text-amber-700" />
                <span>{dict.channels.ivrMinutes}</span>
              </div>
              <p className="text-base font-extrabold text-stone-900">
                {data.usage.ivrMinutesGlobalToday} / {data.limits.ivrMinutesGlobalDay}
              </p>
            </div>
          </section>

          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex items-center justify-between">
            <span className="text-xs font-extrabold text-amber-950">{dict.channels.estSpend}</span>
            <span
              data-testid="admin-spend-total-etb"
              className="text-lg font-extrabold text-amber-950"
            >
              {data.usage.estimatedSpendEtb} ETB
            </span>
          </section>

          <section className="rounded-2xl border border-stone-200 bg-white p-4 space-y-2">
            <h2 className="text-sm font-extrabold text-stone-900">
              {dict.channels.recentActivity}
            </h2>
            {data.recentLogs.length === 0 ? (
              <p className="text-xs text-stone-500">{dict.home.emptyTitle}</p>
            ) : (
              <div className="space-y-1.5">
                {data.recentLogs.slice(0, 15).map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-xs space-y-0.5"
                  >
                    <div className="flex items-center justify-between font-bold text-stone-900">
                      <span>
                        {log.channel.toUpperCase()} · {log.direction}
                      </span>
                      <span className="text-stone-600">
                        {log.units_used} {log.unit_kind}
                      </span>
                    </div>
                    <p className="text-stone-700 line-clamp-2">{log.message_text}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
