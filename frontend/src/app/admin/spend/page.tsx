"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { WorkspaceShell } from "@/components/workspace/WorkspaceShell";
import type { ChannelLog } from "@/lib/types";

interface SpendData {
  day: string;
  usage: {
    speechGlobalToday: number;
    llmGlobalToday: number;
    smsGlobalToday: number;
    ivrMinutesGlobalToday: number;
    estimatedSpendEtb: number;
  };
  limits: {
    speechGlobalDay: number;
    llmGlobalDay: number;
    smsGlobalDay: number;
    ivrMinutesGlobalDay: number;
  };
  recentLogs: ChannelLog[];
}

export default function AdminSpendPage() {
  const { dict } = useApp();
  const router = useRouter();
  const [data, setData] = useState<SpendData | null>(null);

  useEffect(() => {
    fetch("/api/admin/spend", { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (res.status === 403) {
          router.replace("/partner");
          return;
        }
        if (res.ok) setData((await res.json()) as SpendData);
      })
      .catch(() => {});
  }, [router]);

  return (
    <WorkspaceShell title={dict.channels.adminSpendTitle}>
      <div className="mx-auto max-w-4xl px-4 py-8 space-y-6">
        <div>
          <h1 className="font-display text-[28px] font-normal text-[var(--text-primary)]">{dict.channels.adminSpendTitle}</h1>
          <p className="text-[13px] text-[var(--text-secondary)]">Daily UTC usage & estimated spend ({data?.day || "today"}).</p>
        </div>

        <div data-testid="admin-spend-cards" className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
          <div className="surface-panel p-4">
            <p className="text-[11px] text-[var(--text-muted)]">Speech</p>
            <p className="mt-1 text-[18px] font-semibold">
              {data?.usage.speechGlobalToday ?? 0} / {data?.limits.speechGlobalDay ?? 0}
            </p>
          </div>
          <div className="surface-panel p-4">
            <p className="text-[11px] text-[var(--text-muted)]">LLM</p>
            <p className="mt-1 text-[18px] font-semibold">
              {data?.usage.llmGlobalToday ?? 0} / {data?.limits.llmGlobalDay ?? 0}
            </p>
          </div>
          <div className="surface-panel p-4">
            <p className="text-[11px] text-[var(--text-muted)]">SMS</p>
            <p className="mt-1 text-[18px] font-semibold">
              {data?.usage.smsGlobalToday ?? 0} / {data?.limits.smsGlobalDay ?? 0}
            </p>
          </div>
          <div className="surface-panel p-4">
            <p className="text-[11px] text-[var(--text-muted)]">Est. Spend</p>
            <p className="mt-1 text-[18px] font-semibold text-[var(--accent)]">
              {data?.usage.estimatedSpendEtb ?? 0} ETB
            </p>
          </div>
        </div>

        <section className="space-y-2">
          <h2 className="text-[12px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">Recent channel logs</h2>
          <div className="surface-panel divide-y divide-[var(--border-subtle)] px-4">
            {(data?.recentLogs || []).length === 0 ? (
              <p className="py-6 text-center text-[13px] text-[var(--text-muted)]">No channel messages logged yet.</p>
            ) : (
              (data?.recentLogs || []).map((log) => (
                <div key={log.id} className="flex items-center justify-between gap-2 py-2.5 text-[12px]">
                  <div className="min-w-0">
                    <span className="font-medium uppercase text-[var(--text-primary)]">{log.channel}</span>{" "}
                    <span className="text-[var(--text-muted)]">{log.direction}</span>
                    <p className="truncate text-[var(--text-secondary)]">{log.message_text}</p>
                  </div>
                  <span className="shrink-0 text-[11px] text-[var(--text-muted)] tabular-nums">
                    {log.units_used} {log.unit_kind}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </WorkspaceShell>
  );
}
