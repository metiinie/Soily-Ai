"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ExternalLink, ShieldCheck } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { WorkspaceShell } from "@/components/workspace/WorkspaceShell";
import type {
  ConsentAuditLog,
  ConsentGrant,
  ConsentScope,
  Farmer,
  Language,
  PartnerKind,
} from "@/lib/types";

const ALL_SCOPES: Array<{ id: ConsentScope; label: string }> = [
  { id: "plots_boundaries", label: "Plot boundaries" },
  { id: "seasons_crops", label: "Seasons & crops" },
  { id: "yields", label: "Yields" },
  { id: "inputs", label: "Inputs" },
  { id: "harvest_financials", label: "Costs & revenue" },
];

export default function ConsentPage() {
  const { dict, language } = useApp();
  const router = useRouter();
  const [grants, setGrants] = useState<ConsentGrant[]>([]);
  const [logs, setLogs] = useState<ConsentAuditLog[]>([]);
  const [farmers, setFarmers] = useState<Farmer[]>([]);

  const [farmerId, setFarmerId] = useState("");
  const [partnerName, setPartnerName] = useState("Oromia Microfinance");
  const [partnerEmail, setPartnerEmail] = useState("lender@soily.demo");
  const [partnerKind, setPartnerKind] = useState<PartnerKind>("lender");
  const [scopes, setScopes] = useState<ConsentScope[]>([
    "plots_boundaries",
    "seasons_crops",
    "yields",
  ]);
  const [durationDays, setDurationDays] = useState(30);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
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
      setLogs(data.audit_logs || []);
      const flist = data.farmers || [];
      setFarmers(flist);
      setFarmerId((curr) => curr || flist[0]?.id || "");
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleScope = (s: ConsentScope) => {
    setScopes((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  };

  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!farmerId || scopes.length === 0 || !confirmed) {
      setError("Select a farmer, at least one scope, and confirm consent.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/consent-grants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          farmer_id: farmerId,
          partner_name: partnerName.trim(),
          partner_email: partnerEmail.trim(),
          partner_kind: partnerKind,
          scopes,
          duration_days: Number(durationDays) || 30,
          consent_language: (language === "am" || language === "om" ? language : "en") as Language,
          consent_confirmed: true,
          consent_text: `Farmer agreed to share ${scopes.join(", ")} with ${partnerName} for ${durationDays} days.`,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Could not create consent grant.");
        return;
      }
      setConfirmed(false);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (grantId: string) => {
    const res = await fetch(`/api/consent-grants/${grantId}/revoke`, { method: "POST" });
    if (res.ok) await load();
  };

  return (
    <WorkspaceShell title={dict.sharing.consentCenterTitle}>
      <div className="mx-auto max-w-4xl px-4 py-8 space-y-8">
        <div className="space-y-1">
          <h1 className="font-display text-[28px] font-normal tracking-tight text-[var(--text-primary)]">
            {dict.sharing.consentCenterTitle}
          </h1>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Nothing is shared by default. Grant specific fields for a limited time and revoke in one tap.
          </p>
        </div>

        {/* Create grant */}
        <form onSubmit={handleGrant} className="surface-panel p-5 space-y-4 text-[13px]">
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">Grant new partner access</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={farmerId}
              onChange={(e) => setFarmerId(e.target.value)}
              className="input-minimal h-10 px-3"
            >
              {farmers.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.village_or_woreda})
                </option>
              ))}
            </select>
            <input
              value={partnerName}
              onChange={(e) => setPartnerName(e.target.value)}
              placeholder="Partner name"
              className="input-minimal h-10 px-3"
            />
            <input
              type="email"
              value={partnerEmail}
              onChange={(e) => setPartnerEmail(e.target.value)}
              placeholder="partner@example.com"
              className="input-minimal h-10 px-3"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={partnerKind}
                onChange={(e) => setPartnerKind(e.target.value as PartnerKind)}
                className="input-minimal h-10 px-3"
              >
                <option value="lender">Lender</option>
                <option value="insurer">Insurer</option>
                <option value="agronomy_partner">Agronomy</option>
                <option value="other">Other</option>
              </select>
              <input
                type="number"
                min={1}
                max={365}
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value))}
                className="input-minimal h-10 px-3 tabular-nums"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {ALL_SCOPES.map((s) => {
              const active = scopes.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => toggleScope(s.id)}
                  className={`rounded-full px-3 py-1.5 text-[12px] font-medium transition ${
                    active
                      ? "bg-[var(--accent)] text-white"
                      : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-active)]"
                  }`}
                >
                  {s.label}
                </button>
              );
            })}
          </div>

          <label className="flex items-start gap-2.5 text-[12px] text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              data-testid="grant-confirm-checkbox"
              className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
            />
            <span>The farmer understands and approves sharing the selected scopes until expiry.</span>
          </label>

          {error && <p className="text-[12px] text-[var(--danger)]">{error}</p>}

          <button
            type="submit"
            disabled={busy || !farmerId}
            data-testid="grant-submit-btn"
            className="btn-primary h-10 px-5 text-[13px]"
          >
            {busy ? dict.app.loading : "Grant consent & create link"}
          </button>
        </form>

        {/* Grants list */}
        <section className="space-y-2.5">
          <h2 className="text-[12px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Grants ({grants.length})
          </h2>
          {grants.length === 0 ? (
            <p className="text-[13px] text-[var(--text-muted)]">No sharing grants yet.</p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)] surface-panel px-4">
              {grants.map((g) => {
                const revoked = Boolean(g.revoked_at);
                return (
                  <div key={g.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-[13px]">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className={`h-4 w-4 ${revoked ? "text-[var(--text-muted)]" : "text-[var(--accent)]"}`} />
                        <span className="font-medium text-[var(--text-primary)]">{g.partner_name}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${revoked ? "bg-black/[0.06] text-[var(--text-muted)]" : "bg-[var(--accent-soft)] text-[var(--accent)]"}`}>
                          {revoked ? "Revoked" : `Active until ${g.expires_at.slice(0, 10)}`}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        {g.partner_email} · {g.scopes.join(", ")}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {g.share_token && (
                        <Link
                          href={`/share/${encodeURIComponent(g.share_token)}`}
                          data-testid={`share-link-${g.id}`}
                          className="btn-outline inline-flex h-8 items-center gap-1 px-2.5 text-[12px]"
                        >
                          <span>Share link</span>
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      )}
                      {!revoked && (
                        <button
                          type="button"
                          onClick={() => void handleRevoke(g.id)}
                          data-testid={`revoke-grant-${g.id}`}
                          className="btn-outline h-8 px-2.5 text-[12px] text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Audit log */}
        <section data-testid="consent-audit-log-card" className="space-y-2.5">
          <h2 className="text-[12px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Audit log ({logs.length})
          </h2>
          <div className="surface-panel overflow-x-auto px-4">
            <table className="w-full text-left text-[12px]">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                  <th className="py-2.5 pr-3 font-medium">Action</th>
                  <th className="py-2.5 pr-3 font-medium">Actor</th>
                  <th className="py-2.5 pr-3 font-medium">Channel</th>
                  <th className="py-2.5 font-medium">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">{l.action}</td>
                    <td className="py-2 pr-3 text-[var(--text-secondary)]">{l.actor_email}</td>
                    <td className="py-2 pr-3 text-[var(--text-muted)]">{l.channel}</td>
                    <td className="py-2 text-[var(--text-secondary)]">{l.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </WorkspaceShell>
  );
}
