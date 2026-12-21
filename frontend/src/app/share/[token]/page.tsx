"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertCircle, Download, ShieldCheck, Sprout } from "lucide-react";
import type { VerifiedProductionRecord } from "@/lib/types";

interface ShareResponse {
  verified: boolean;
  partner_name: string;
  partner_kind: string;
  granted_at: string;
  expires_at: string;
  record: VerifiedProductionRecord;
  error?: string;
}

export default function ShareVerificationPage() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<ShareResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/share/${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (res) => {
        const json = (await res.json()) as ShareResponse;
        if (!res.ok) {
          setError(json.error || "Link is expired or revoked.");
          return;
        }
        setData(json);
      })
      .catch(() => setError("Could not load shared record."))
      .finally(() => setLoading(false));
  }, [token]);

  return (
    <div className="min-h-[100dvh] bg-[var(--bg-canvas)] px-4 py-12">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center gap-2 text-[var(--text-primary)]">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent)] text-white">
            <Sprout className="h-4 w-4" />
          </span>
          <span className="text-[15px] font-semibold">Soily Verified Record</span>
        </div>

        {loading ? (
          <p className="text-[13px] text-[var(--text-muted)]">Verifying signature...</p>
        ) : error || !data ? (
          <div data-testid="share-error-card" className="surface-panel p-8 text-center space-y-2">
            <AlertCircle className="mx-auto h-7 w-7 text-[var(--danger)]" />
            <h1 className="text-[18px] font-medium text-[var(--text-primary)]">Access unavailable</h1>
            <p className="text-[13px] text-[var(--text-secondary)]">{error || "This link is no longer valid."}</p>
          </div>
        ) : (
          <div data-testid="share-verified-card" className="surface-panel p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent)] mb-2">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>{data.verified ? "Verified HMAC-SHA256 Signature" : "Signature check failed"}</span>
                </div>
                <h1 className="font-display text-[26px] font-normal text-[var(--text-primary)]">{data.record.farmer_name}</h1>
                <p className="text-[13px] text-[var(--text-secondary)]">
                  {data.record.village_or_woreda} · Shared with {data.partner_name}
                </p>
              </div>
              <a
                href={`/api/share/${encodeURIComponent(token)}/pdf`}
                className="btn-outline inline-flex h-9 items-center gap-1.5 px-3.5 text-[12px]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Signed PDF</span>
              </a>
            </div>

            <div className="space-y-3">
              {data.record.plots.map((p) => (
                <div key={p.plot_id} className="surface-subtle p-4 space-y-1.5 text-[13px]">
                  <p className="font-semibold text-[var(--text-primary)] tabular-nums">
                    {p.name} · {p.area_ha} ha
                  </p>
                  {p.seasons && p.seasons.length > 0 && (
                    <div className="space-y-1 text-[12px] text-[var(--text-secondary)] tabular-nums">
                      {p.seasons.map((s, idx) => (
                        <p key={idx}>
                          {s.year} {s.season} · {s.crop}
                          {s.yield_quintal !== undefined ? ` · ${s.yield_quintal} q (${s.yield_q_per_ha} q/ha)` : ""}
                          {s.revenue_etb !== undefined ? ` · Rev ${s.revenue_etb.toLocaleString()} ETB` : ""}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="border-t border-[var(--border-subtle)] pt-3 text-[11px] text-[var(--text-muted)] font-mono break-all space-y-1">
              <p>Expires: {data.expires_at.slice(0, 10)}</p>
              <p>SHA-256: {data.record.record_hash}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
