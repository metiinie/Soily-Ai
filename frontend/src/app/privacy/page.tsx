"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Lock, ShieldCheck, Trash2 } from "lucide-react";
import { useApp } from "@/components/AppContext";
import type { Farmer } from "@/lib/types";

export default function PrivacyPage() {
  const { dict, user } = useApp();
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [loading, setLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    fetch("/api/farmers", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { farmers: [] }))
      .then((d: { farmers?: Farmer[] }) => setFarmers(d.farmers || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [user]);

  const handleWithdraw = async (farmerId: string) => {
    if (typeof window !== "undefined" && !window.confirm(dict.privacy.withdrawConfirm)) {
      return;
    }
    setDeletingId(farmerId);
    try {
      const res = await fetch(`/api/farmers/${farmerId}`, { method: "DELETE" });
      if (res.ok) {
        setFarmers((prev) => prev.filter((f) => f.id !== farmerId));
      }
    } finally {
      setDeletingId(null);
    }
  };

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
          <h1 className="text-lg font-extrabold text-stone-900">{dict.privacy.title}</h1>
        </div>
        {user && user.role !== "partner" && (
          <Link
            href="/consent"
            data-testid="open-consent-center-link"
            className="flex min-h-[44px] items-center rounded-xl bg-emerald-800 px-3 text-xs font-bold text-white"
          >
            {dict.sharing.consentCenterTitle}
          </Link>
        )}
      </div>

      <section
        data-testid="privacy-policy-card"
        className="rounded-2xl border border-emerald-200 bg-white p-4 space-y-3 text-sm text-stone-700"
      >
        <div className="flex items-center gap-2 text-emerald-900 font-extrabold">
          <ShieldCheck className="h-5 w-5 text-emerald-700" />
          <span>{dict.privacy.title}</span>
        </div>
        <p className="text-xs leading-relaxed">{dict.privacy.intro}</p>

        <div className="rounded-xl bg-stone-50 p-3 space-y-1">
          <h2 className="text-xs font-extrabold text-stone-900">{dict.privacy.whatWeKeepTitle}</h2>
          <p className="text-xs leading-relaxed">{dict.privacy.whatWeKeepBody}</p>
        </div>

        <div className="rounded-xl bg-stone-50 p-3 space-y-1">
          <h2 className="text-xs font-extrabold text-stone-900">{dict.privacy.whoSeesTitle}</h2>
          <p className="text-xs leading-relaxed">{dict.privacy.whoSeesBody}</p>
        </div>

        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-1">
          <h2 className="text-xs font-extrabold text-amber-950">{dict.privacy.withdrawTitle}</h2>
          <p className="text-xs leading-relaxed text-amber-950/90">{dict.privacy.withdrawBody}</p>
        </div>
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white p-4 space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-extrabold text-stone-900">
          <Lock className="h-4 w-4 text-emerald-700" />
          <span>{dict.privacy.recordedConsentsTitle}</span>
        </h2>

        {!user ? (
          <p className="text-xs text-stone-600">{dict.privacy.noFarmers}</p>
        ) : loading ? (
          <p className="text-xs text-stone-500">{dict.app.loading}</p>
        ) : farmers.length === 0 ? (
          <p className="text-xs text-stone-500">{dict.home.emptyTitle}</p>
        ) : (
          <div className="space-y-2">
            {farmers.map((f) => (
              <div
                key={f.id}
                data-testid={`consent-row-${f.id}`}
                className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs"
              >
                <div>
                  <p className="font-extrabold text-stone-900">{f.name}</p>
                  <p className="text-stone-600">{f.village_or_woreda}</p>
                  <p className="text-[11px] text-emerald-800">
                    {dict.privacy.consentedAt}: {new Date(f.consent_at).toLocaleString()}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={deletingId === f.id}
                  onClick={() => void handleWithdraw(f.id)}
                  data-testid={`withdraw-farmer-${f.id}`}
                  className="flex min-h-[40px] items-center gap-1 rounded-xl border border-rose-300 bg-rose-50 px-2.5 text-xs font-bold text-rose-800"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{dict.privacy.withdrawBtn}</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
