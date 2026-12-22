"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Download, LogOut, Moon, ShieldCheck, Sprout, Sun } from "lucide-react";
import { SUPPORTED_LANGUAGES } from "@/i18n";
import { useApp } from "@/components/AppContext";
import type { Language, VerifiedProductionRecord } from "@/lib/types";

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
  const { user, setUser, dict, language, setLanguage, theme, toggleTheme } = useApp();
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
    <div className="min-h-[100dvh] bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="flex h-[56px] items-center justify-between border-b border-[var(--border-subtle)] px-4 sm:px-6 bg-[var(--bg-elevated)]">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-fg)]">
            <Sprout className="h-4 w-4" />
          </span>
          <div className="leading-tight">
            <span className="text-[14.5px] font-semibold block">{dict.sharing.partnerPortalTitle}</span>
            <span className="text-[11px] text-[var(--text-muted)]">{user?.email || ""}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="hidden sm:flex items-center gap-0.5 rounded-xl p-0.5 bg-[var(--bg-subtle)]">
            {SUPPORTED_LANGUAGES.map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => setLanguage(opt.code as Language)}
                className="rounded-lg px-2 py-1 text-[11px] font-semibold"
                style={
                  language === opt.code
                    ? { backgroundColor: "var(--bg-elevated)", color: "var(--text-primary)" }
                    : { color: "var(--text-secondary)" }
                }
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button type="button" onClick={toggleTheme} className="btn-ghost flex h-8 w-8 items-center justify-center" aria-label="Toggle theme">
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <Link href="/privacy" className="btn-ghost px-2.5 py-1.5 text-[12.5px]">
            {dict.app.privacyLink}
          </Link>
          <button type="button" onClick={() => void signOut()} className="btn-ghost flex h-8 w-8 items-center justify-center" title={dict.app.signOut}>
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 sm:px-6 py-8 space-y-6">
        <div className="space-y-1.5">
          <h1 className="font-display text-[28px] sm:text-[32px] font-normal tracking-tight">
            {dict.sharing.partnerPortalTitle}
          </h1>
          <p className="text-[13.5px] text-[var(--text-secondary)]">
            {dict.sharing.partnerPortalNotice}
          </p>
        </div>

        {loading ? (
          <p className="text-[13.5px] text-[var(--text-muted)]">{dict.app.loading}</p>
        ) : records.length === 0 ? (
          <div data-testid="partner-empty-state" className="surface-panel p-10 text-center space-y-2.5">
            <ShieldCheck className="mx-auto h-8 w-8 text-[var(--text-muted)]" />
            <p className="text-[15px] font-medium">{dict.sharing.noGrantedRecords}</p>
            <p className="text-[13px] text-[var(--text-secondary)]">
              Records appear here only while a farmer&apos;s consent grant is active and unrevoked.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {records.map((item) => (
              <div key={item.grant_id} className="surface-panel p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-[18px] font-semibold text-[var(--text-primary)]">
                      {item.record.farmer_name}
                    </h2>
                    <p className="text-[13px] text-[var(--text-secondary)]">
                      {item.record.village_or_woreda} · Granted {item.granted_at.slice(0, 10)} · Expires{" "}
                      {item.expires_at.slice(0, 10)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3 py-1 text-[12px] font-medium text-[var(--accent)]">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {item.verified ? dict.sharing.verifiedSignature : "Unverified"}
                    </span>
                    <a
                      href={`/api/partner/records/${item.grant_id}/pdf`}
                      className="btn-outline inline-flex min-h-[38px] items-center gap-1.5 px-3.5 text-[12.5px]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{dict.sharing.downloadSignedPdf}</span>
                    </a>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {item.scopes.map((s) => (
                    <span key={s} className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11.5px] text-[var(--text-secondary)]">
                      {s.replace(/_/g, " ")}
                    </span>
                  ))}
                </div>

                <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] pt-2">
                  {item.record.plots.map((p) => (
                    <div key={p.plot_id} className="py-3 text-[13.5px] space-y-1">
                      <p className="font-semibold text-[var(--text-primary)] tabular-nums">
                        {p.name} ({p.area_ha} ha)
                      </p>
                      {p.seasons && p.seasons.length > 0 && (
                        <p className="text-[12.5px] text-[var(--text-secondary)] tabular-nums">
                          {p.seasons
                            .map(
                              (s) =>
                                `${s.year} ${s.season} ${s.crop}` +
                                (s.yield_quintal !== undefined ? ` · ${s.yield_quintal} q (${s.yield_q_per_ha} q/ha)` : "") +
                                (s.revenue_etb !== undefined ? ` · ${s.revenue_etb.toLocaleString()} ETB` : "")
                            )
                            .join(" | ")}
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
