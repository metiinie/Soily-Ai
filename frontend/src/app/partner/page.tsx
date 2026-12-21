"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Download, LogOut, ShieldCheck, Sprout } from "lucide-react";
import { useApp } from "@/components/AppContext";
import type { VerifiedProductionRecord } from "@/lib/types";

interface PartnerRecordItem {
  grant_id: string;
  partner_name: string;
  partner_kind: string;
  granted_at: string;
  expires_at: string;
  scopes: string[];
  verified: boolean;
  record: VerifiedProductionRecord;
}

export default function PartnerPortalPage() {
  const { user, setUser, dict } = useApp();
  const router = useRouter();
  const [records, setRecords] = useState<PartnerRecordItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/partner/records", { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as { records: PartnerRecordItem[] };
          setRecords(data.records || []);
        }
      })
      .finally(() => setLoading(false));
  }, [router]);

  const signOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.push("/login");
  };

  return (
    <div className="min-h-[100dvh] bg-[var(--bg-canvas)]">
      <header className="flex h-[52px] items-center justify-between border-b border-[var(--border-subtle)] px-4 sm:px-6 bg-[var(--bg-canvas)]">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent)] text-white">
            <Sprout className="h-4 w-4" />
          </span>
          <span className="text-[14px] font-semibold text-[var(--text-primary)]">{dict.sharing.partnerPortalTitle}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden sm:inline text-[12px] text-[var(--text-muted)]">{user?.email}</span>
          <Link href="/privacy" className="btn-ghost px-2.5 py-1.5 text-[12px]">
            {dict.app.privacyLink}
          </Link>
          <button type="button" onClick={() => void signOut()} className="btn-ghost flex h-8 w-8 items-center justify-center" title={dict.app.signOut}>
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 space-y-6">
        <div className="space-y-1">
          <h1 className="font-display text-[28px] font-normal tracking-tight text-[var(--text-primary)]">
            {dict.sharing.partnerPortalTitle}
          </h1>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Read-only view showing only active, unrevoked records explicitly granted by farmers.
          </p>
        </div>

        {loading ? (
          <p className="text-[13px] text-[var(--text-muted)]">{dict.app.loading}</p>
        ) : records.length === 0 ? (
          <div data-testid="partner-empty-state" className="surface-panel p-10 text-center space-y-2">
            <ShieldCheck className="mx-auto h-7 w-7 text-[var(--text-muted)]" />
            <p className="text-[14px] font-medium text-[var(--text-primary)]">No active shared records</p>
            <p className="text-[12px] text-[var(--text-secondary)]">
              Records appear here only after a farmer grants time-limited consent.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {records.map((item) => (
              <div key={item.grant_id} className="surface-panel p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
                      {item.record.farmer_name}
                    </h2>
                    <p className="text-[12px] text-[var(--text-secondary)]">
                      {item.record.village_or_woreda} · Expires {item.expires_at.slice(0, 10)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent)]">
                      <ShieldCheck className="h-3 w-3" />
                      {item.verified ? "HMAC Verified" : "Unverified"}
                    </span>
                    <a
                      href={`/api/partner/records/${item.grant_id}/pdf`}
                      className="btn-outline inline-flex h-8 items-center gap-1.5 px-3 text-[12px]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>PDF</span>
                    </a>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {item.scopes.map((s) => (
                    <span key={s} className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
                      {s.replace(/_/g, " ")}
                    </span>
                  ))}
                </div>

                <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] pt-2">
                  {item.record.plots.map((p) => (
                    <div key={p.plot_id} className="py-2.5 text-[13px] space-y-1">
                      <p className="font-medium text-[var(--text-primary)] tabular-nums">
                        {p.name} ({p.area_ha} ha)
                      </p>
                      {p.seasons && p.seasons.length > 0 && (
                        <p className="text-[12px] text-[var(--text-secondary)] tabular-nums">
                          {p.seasons
                            .map(
                              (s) =>
                                `${s.year} ${s.season} ${s.crop}` +
                                (s.yield_quintal !== undefined ? ` (${s.yield_quintal} q)` : "")
                            )
                            .join(" · ")}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
