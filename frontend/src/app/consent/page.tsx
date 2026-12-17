"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, Download, ExternalLink, Lock, ShieldCheck, XCircle } from "lucide-react";
import { useApp } from "@/components/AppContext";
import type {
  ConsentAuditLog,
  ConsentGrant,
  ConsentScope,
  Farmer,
  PartnerKind,
} from "@/lib/types";

const ALL_SCOPES: ConsentScope[] = [
  "plots_boundaries",
  "seasons_crops",
  "yields",
  "inputs",
  "harvest_financials",
];

export default function ConsentCenterPage() {
  const { dict, language } = useApp();
  const router = useRouter();

  const [grants, setGrants] = useState<ConsentGrant[]>([]);
  const [auditLogs, setAuditLogs] = useState<ConsentAuditLog[]>([]);
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [loading, setLoading] = useState(true);

  const [farmerId, setFarmerId] = useState("");
  const [partnerName, setPartnerName] = useState("Oromia Microfinance (Demo Lender)");
  const [partnerEmail, setPartnerEmail] = useState("lender@soily.demo");
  const [partnerKind, setPartnerKind] = useState<PartnerKind>("lender");
  const [scopes, setScopes] = useState<ConsentScope[]>([
    "plots_boundaries",
    "seasons_crops",
    "yields",
  ]);
  const [durationDays, setDurationDays] = useState<number>(30);
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/consent-grants", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (res.status === 403) {
        router.replace("/partner");
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as {
          grants: ConsentGrant[];
          audit_logs: ConsentAuditLog[];
          farmers: Farmer[];
        };
        setGrants(data.grants || []);
        setAuditLogs(data.audit_logs || []);
        setFarmers(data.farmers || []);
        if (!farmerId && data.farmers?.length > 0) {
          setFarmerId(data.farmers[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [router, farmerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleScope = (scope: ConsentScope) => {
    setScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const scopeLabel = (s: ConsentScope) => {
    switch (s) {
      case "plots_boundaries":
        return dict.sharing.scopePlots;
      case "seasons_crops":
        return dict.sharing.scopeSeasons;
      case "yields":
        return dict.sharing.scopeYields;
      case "inputs":
        return dict.sharing.scopeInputs;
      case "harvest_financials":
        return dict.sharing.scopeFinancials;
    }
  };

  const handleGrant = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!confirmed || scopes.length === 0 || !farmerId) {
      setError("Select a farmer, at least one scope, and confirm consent.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/consent-grants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          farmer_id: farmerId,
          partner_email: partnerEmail,
          partner_name: partnerName,
          partner_kind: partnerKind,
          scopes,
          duration_days: durationDays,
          consent_language: language,
          consent_confirmed: true,
          consent_text: dict.sharing.consentDeclaration,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Could not create grant");
        return;
      }
      setConfirmed(false);
      await load();
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async (grantId: string) => {
    setRevokingId(grantId);
    try {
      await fetch(`/api/consent-grants/${grantId}/revoke`, { method: "POST" });
      await load();
    } finally {
      setRevokingId(null);
    }
  };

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
        {farmerId && (
          <a
            href={`/api/farmers/${farmerId}/production-record.pdf`}
            data-testid="direct-signed-pdf-link"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-700 bg-white px-3 text-xs font-bold text-emerald-900"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{dict.sharing.downloadSignedPdf}</span>
          </a>
        )}
      </div>

      <section className="rounded-2xl border border-emerald-200 bg-white p-4 space-y-3 shadow-xs">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-emerald-700" />
          <h1 className="text-lg font-extrabold text-stone-900">
            {dict.sharing.consentCenterTitle}
          </h1>
        </div>
        <p className="rounded-xl bg-emerald-50 p-3 text-xs font-medium text-emerald-950">
          {dict.sharing.consentCenterDesc}
        </p>

        <form onSubmit={handleGrant} className="space-y-3 text-xs">
          <div>
            <label className="block font-bold text-stone-700 mb-1">
              {dict.sharing.chooseFarmer}
            </label>
            <select
              value={farmerId}
              onChange={(e) => setFarmerId(e.target.value)}
              data-testid="grant-farmer-select"
              className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm"
            >
              {farmers.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.village_or_woreda})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label className="block font-bold text-stone-700 mb-1">
                {dict.sharing.partnerName}
              </label>
              <input
                type="text"
                required
                value={partnerName}
                onChange={(e) => setPartnerName(e.target.value)}
                data-testid="grant-partner-name"
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block font-bold text-stone-700 mb-1">
                {dict.sharing.partnerEmail}
              </label>
              <input
                type="email"
                required
                value={partnerEmail}
                onChange={(e) => setPartnerEmail(e.target.value)}
                data-testid="grant-partner-email"
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-bold text-stone-700 mb-1">
                {dict.sharing.partnerKind}
              </label>
              <select
                value={partnerKind}
                onChange={(e) => setPartnerKind(e.target.value as PartnerKind)}
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-stone-50 px-2.5 text-sm"
              >
                <option value="lender">{dict.sharing.kindLender}</option>
                <option value="insurer">{dict.sharing.kindInsurer}</option>
                <option value="agronomy_partner">{dict.sharing.kindAgronomy}</option>
                <option value="other">{dict.sharing.kindOther}</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-stone-700 mb-1">
                {dict.sharing.durationTitle}
              </label>
              <select
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value))}
                data-testid="grant-duration-select"
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-stone-50 px-2.5 text-sm"
              >
                <option value={7}>{dict.sharing.days7}</option>
                <option value={30}>{dict.sharing.days30}</option>
                <option value={90}>{dict.sharing.days90}</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="font-bold text-stone-700">{dict.sharing.scopesTitle}</p>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {ALL_SCOPES.map((s) => (
                <label
                  key={s}
                  className="flex min-h-[40px] items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={scopes.includes(s)}
                    onChange={() => toggleScope(s)}
                    data-testid={`scope-${s}`}
                  />
                  <span className="font-semibold text-stone-800">{scopeLabel(s)}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
            <p className="text-xs leading-relaxed text-amber-950">
              {dict.sharing.consentDeclaration}
            </p>
            <label className="flex items-center gap-2 font-bold text-amber-950 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                data-testid="grant-confirm-checkbox"
              />
              <span>{dict.sharing.confirmConsentCheck}</span>
            </label>
          </div>

          {error && <p className="text-xs font-semibold text-rose-700">{error}</p>}

          <button
            type="submit"
            disabled={submitting || loading}
            data-testid="grant-submit-btn"
            className="min-h-[48px] w-full rounded-xl bg-emerald-800 px-4 text-sm font-extrabold text-white disabled:opacity-60"
          >
            {submitting ? dict.app.loading : dict.sharing.grantBtn}
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white p-4 space-y-3 shadow-xs">
        <h2 className="text-base font-extrabold text-stone-900">
          {dict.sharing.activeGrantsTitle}
        </h2>
        {grants.length === 0 ? (
          <p className="text-xs text-stone-500">{dict.sharing.consentCenterDesc}</p>
        ) : (
          <div className="space-y-2.5">
            {grants.map((g) => {
              const expired = new Date(g.expires_at).getTime() <= Date.now();
              const statusLabel = g.revoked_at
                ? dict.sharing.revokedBadge
                : expired
                  ? dict.sharing.expiredBadge
                  : dict.sharing.activeBadge;
              const statusClass = g.revoked_at
                ? "bg-rose-100 text-rose-900"
                : expired
                  ? "bg-stone-200 text-stone-700"
                  : "bg-emerald-100 text-emerald-900";
              return (
                <div
                  key={g.id}
                  data-testid={`grant-card-${g.id}`}
                  className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-extrabold text-stone-900">
                        {g.partner_name} ({g.partner_email})
                      </p>
                      <p className="text-[11px] text-stone-600">
                        {g.farmer_name || g.farmer_id} · {g.consent_language.toUpperCase()} ·
                        Expires {g.expires_at.slice(0, 10)}
                      </p>
                    </div>
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${statusClass}`}>
                      {statusLabel}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-700">
                    <strong>{dict.sharing.scopesTitle}:</strong> {g.scopes.join(", ")}
                  </p>
                  {!g.revoked_at && !expired && (
                    <div className="flex flex-wrap gap-2">
                      {g.share_token && (
                        <>
                          <Link
                            href={`/share/${encodeURIComponent(g.share_token)}`}
                            data-testid={`share-link-${g.id}`}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 font-bold text-stone-800"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>{dict.sharing.openShareLink}</span>
                          </Link>
                          <a
                            href={`/api/share/${encodeURIComponent(g.share_token)}/pdf`}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 font-bold text-stone-800"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>{dict.sharing.downloadSignedPdf}</span>
                          </a>
                        </>
                      )}
                      <button
                        type="button"
                        disabled={revokingId === g.id}
                        onClick={() => void handleRevoke(g.id)}
                        data-testid={`revoke-grant-${g.id}`}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-rose-700 px-3 font-bold text-white"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>{dict.sharing.revokeBtn}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section
        data-testid="consent-audit-log-card"
        className="rounded-2xl border border-stone-200 bg-white p-4 space-y-2.5 shadow-xs"
      >
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-emerald-700" />
          <h2 className="text-base font-extrabold text-stone-900">
            {dict.sharing.auditLogTitle}
          </h2>
        </div>
        {auditLogs.length === 0 ? (
          <p className="text-xs text-stone-500">{dict.orgs.missing}</p>
        ) : (
          <div className="space-y-1.5">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2 font-bold text-stone-900">
                  <span className="uppercase">{log.action}</span>
                  <span className="text-[11px] font-normal text-stone-500">
                    {new Date(log.created_at).toLocaleString()}
                  </span>
                </div>
                <p className="text-[11px] text-stone-700">
                  {log.actor_email} · {log.channel} · Scopes: {log.scopes_accessed.join(", ")}
                </p>
                {log.note && <p className="text-[11px] text-stone-500">{log.note}</p>}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
