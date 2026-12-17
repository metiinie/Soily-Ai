"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Download, Lock, RefreshCw } from "lucide-react";
import { useApp } from "@/components/AppContext";
import type { ConsentScope, VerifiedProductionRecord } from "@/lib/types";

interface PartnerGrantItem {
  grant_id: string;
  partner_name: string;
  partner_kind: string;
  granted_at: string;
  expires_at: string;
  consent_language: string;
  scopes: ConsentScope[];
  verified: boolean;
  record: VerifiedProductionRecord;
}

export default function PartnerPortalPage() {
  const { dict } = useApp();
  const router = useRouter();
  const [records, setRecords] = useState<PartnerGrantItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/partner/records", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (res.status === 403) {
        setError("Partner account required (sign in as Demo Lender or partner account).");
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as { records: PartnerGrantItem[] };
        setRecords(data.records || []);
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
        <div className="flex items-center gap-2">
          <Lock className="h-5 w-5 text-emerald-800" />
          <h1 className="text-lg font-extrabold text-stone-900">
            {dict.sharing.partnerPortalTitle}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-stone-300 bg-white px-3 text-xs font-bold text-stone-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>{dict.app.retry}</span>
        </button>
      </div>

      <p className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs font-medium text-sky-950">
        {dict.sharing.partnerPortalNotice}
      </p>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {!loading && !error && records.length === 0 && (
        <div
          data-testid="partner-empty-state"
          className="rounded-2xl border border-stone-200 bg-white p-5 text-center text-xs font-semibold text-stone-600"
        >
          {dict.sharing.noGrantedRecords}
        </div>
      )}

      <div className="space-y-3">
        {records.map((item) => (
          <section
            key={item.grant_id}
            data-testid={`partner-record-${item.grant_id}`}
            className="rounded-2xl border border-stone-200 bg-white p-4 space-y-2.5 text-xs shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-stone-900">
                  {item.record.farmer_name}
                </h2>
                <p className="text-stone-600">{item.record.village_or_woreda}</p>
              </div>
              {item.verified && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-900">
                  <CheckCircle2 className="h-3 w-3" />
                  <span>{dict.sharing.verifiedSignature}</span>
                </span>
              )}
            </div>

            <p className="text-[11px] text-stone-600">
              Granted: {item.granted_at.slice(0, 10)} · Expires: {item.expires_at.slice(0, 10)} ·
              Scopes: <strong>{item.scopes.join(", ")}</strong>
            </p>

            <div className="space-y-2">
              {item.record.plots.map((p) => (
                <div
                  key={p.plot_id}
                  className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 space-y-1"
                >
                  <p className="font-bold text-stone-900">
                    {p.name} ({p.area_ha} ha)
                  </p>
                  {p.geometry && (
                    <p className="text-[11px] font-mono text-stone-600">
                      Boundary: {p.geometry.type}
                    </p>
                  )}
                  {p.seasons &&
                    p.seasons.map((s, idx) => (
                      <p key={idx} className="text-[11px] text-stone-700">
                        {s.year} {s.season} · Crop: {s.crop}
                        {s.yield_quintal !== undefined ? ` · Yield: ${s.yield_quintal} q` : ""}
                        {s.revenue_etb !== undefined
                          ? ` · Cost: ${s.total_cost_etb} ETB / Rev: ${s.revenue_etb} ETB`
                          : ""}
                      </p>
                    ))}
                  {p.inputs && (
                    <p className="text-[11px] text-stone-700">
                      Inputs: {p.inputs.map((i) => i.summary).join("; ") || "None"}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <a
              href={`/api/partner/records/${item.grant_id}/pdf`}
              data-testid={`partner-pdf-${item.grant_id}`}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-800 px-3 font-bold text-white"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{dict.sharing.downloadSignedPdf}</span>
            </a>
          </section>
        ))}
      </div>
    </div>
  );
}
