"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CheckCircle2, Download, ShieldAlert } from "lucide-react";
import { useApp } from "@/components/AppContext";
import type { VerifiedProductionRecord } from "@/lib/types";

interface ShareResponse {
  verified: boolean;
  partner_name: string;
  partner_kind: string;
  granted_at: string;
  expires_at: string;
  consent_language: string;
  record: VerifiedProductionRecord;
}

export default function ShareVerificationPage() {
  const { token } = useParams<{ token: string }>();
  const { dict } = useApp();
  const [data, setData] = useState<ShareResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/share/${encodeURIComponent(token)}`, { cache: "no-store" });
        const json = (await res.json()) as ShareResponse & { error?: string };
        if (!active) return;
        if (!res.ok) {
          setError(json.error || "Share link unavailable");
        } else {
          setData(json);
        }
      } catch {
        if (active) setError("Could not verify share link");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [token]);

  if (loading) {
    return <p className="p-4 text-sm text-stone-600">{dict.app.loading}</p>;
  }

  if (error || !data) {
    return (
      <div
        data-testid="share-error-card"
        className="rounded-2xl border border-rose-200 bg-rose-50 p-5 space-y-2 text-sm text-rose-900"
      >
        <div className="flex items-center gap-2 font-extrabold">
          <ShieldAlert className="h-5 w-5" />
          <span>{error || "Access denied"}</span>
        </div>
      </div>
    );
  }

  const { record } = data;

  return (
    <div className="space-y-4">
      <section
        data-testid="share-verified-card"
        className="soily-card border-emerald-200 p-4 space-y-3 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-stone-900">
              {record.farmer_name}
            </h1>
            <p className="text-stone-600">{record.village_or_woreda}</p>
          </div>
          {data.verified && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-900">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{dict.sharing.verifiedSignature}</span>
            </span>
          )}
        </div>

        <p className="text-stone-600 tabular-nums">
          Shared with <strong>{data.partner_name}</strong> ({data.partner_kind}) · Expires{" "}
          {data.expires_at.slice(0, 10)} · Scopes: {record.scopes_included.join(", ")}
        </p>

        <div className="space-y-2">
          {record.plots.map((p) => (
            <div key={p.plot_id} className="soily-card-subtle p-3 space-y-1">
              <p className="font-extrabold text-stone-900">
                {p.name} ({p.area_ha} ha)
              </p>
              {p.geometry && (
                <p className="text-[11px] font-mono text-stone-600">Geometry: {p.geometry.type}</p>
              )}
              {p.seasons &&
                p.seasons.map((s, i) => (
                  <p key={i} className="text-stone-700 tabular-nums">
                    {s.year} {s.season} · Crop: {s.crop}
                    {s.yield_quintal !== undefined ? ` · Yield: ${s.yield_quintal} q` : ""}
                    {s.revenue_etb !== undefined
                      ? ` · Cost: ${s.total_cost_etb} ETB, Rev: ${s.revenue_etb} ETB`
                      : ""}
                  </p>
                ))}
              {p.inputs && (
                <p className="text-stone-700">
                  Inputs: {p.inputs.map((i) => i.summary).join("; ") || "None"}
                </p>
              )}
            </div>
          ))}
        </div>

        <p className="break-all font-mono text-[10px] text-stone-500">
          SHA-256: {record.record_hash}
        </p>

        <a
          href={`/api/share/${encodeURIComponent(token)}/pdf`}
          data-testid="share-pdf-btn"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#1a5338] px-4 font-extrabold text-white"
        >
          <Download className="h-4 w-4 text-lime-300" />
          <span>{dict.sharing.downloadSignedPdf}</span>
        </a>
      </section>
    </div>
  );
}
