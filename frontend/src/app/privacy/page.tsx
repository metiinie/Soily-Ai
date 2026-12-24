"use client";

import { useEffect, useState } from "react";
import { ShieldCheck, Trash2 } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { WorkspaceShell } from "@/components/workspace/WorkspaceShell";
import type { Farmer } from "@/lib/types";

export default function PrivacyPage() {
  const { dict, user } = useApp();
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!user || user.role === "partner") return;
    fetch("/api/farmers", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { farmers?: Farmer[] } | null) => {
        if (data?.farmers) setFarmers(data.farmers);
      })
      .catch(() => {});
  }, [user]);

  const withdrawFarmer = async (farmer: Farmer) => {
    if (!window.confirm(`Withdraw consent and delete all records for ${farmer.name}?`)) return;
    const res = await fetch(`/api/farmers/${farmer.id}`, { method: "DELETE" });
    if (res.ok) {
      setFarmers((prev) => prev.filter((f) => f.id !== farmer.id));
      window.dispatchEvent(new CustomEvent("soily-plots-changed"));
      setStatus(`Deleted records for ${farmer.name}.`);
    }
  };

  return (
    <WorkspaceShell title={dict.app.privacyLink}>
      <div className="mx-auto max-w-2xl px-4 py-10 space-y-6">
        <div className="space-y-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <h1 className="font-display text-[28px] font-normal text-[var(--text-primary)]">{dict.app.privacyLink}</h1>
          <p className="text-[14px] leading-relaxed text-[var(--text-secondary)]">
            Plot boundaries, soil photos, voice notes, and harvest history are private by default and protected with organization and ownership access controls. Nothing is shared with lenders, insurers, or partners unless a farmer explicitly grants time-limited consent.
          </p>
        </div>

        <div className="surface-panel p-5 space-y-2 text-[13px] text-[var(--text-secondary)] leading-relaxed">
          <p><strong className="text-[var(--text-primary)]">Private by default:</strong> Only the owner account sees plot data and private media.</p>
          <p><strong className="text-[var(--text-primary)]">Photos give cues only:</strong> Soil images never generate nutrient numbers.</p>
          <p><strong className="text-[var(--text-primary)]">Right to withdraw:</strong> Delete a farmer record at any time to remove their plots, media, and history.</p>
        </div>

        {status && <p className="text-[13px] text-[var(--accent)]">{status}</p>}

        {user && user.role !== "partner" && farmers.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="text-[13px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Consent records
            </h2>
            <div className="divide-y divide-[var(--border-subtle)] surface-panel px-4">
              {farmers.map((f) => (
                <div key={f.id} className="flex items-center justify-between gap-2 py-3 text-[13px]">
                  <div>
                    <p className="font-medium text-[var(--text-primary)]">{f.name}</p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {f.village_or_woreda} · Consent {f.consent_at.slice(0, 10)}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid={`withdraw-farmer-${f.id}`}
                    onClick={() => void withdrawFarmer(f)}
                    className="btn-outline inline-flex h-8 items-center gap-1 px-2.5 text-[11px] text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Withdraw</span>
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </WorkspaceShell>
  );
}
