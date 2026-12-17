"use client";

import Link from "next/link";
import { useState } from "react";
import { BarChart3, CheckCircle2, Phone, Send, XCircle } from "lucide-react";
import { useApp } from "./AppContext";
import type { ChannelKind, ChannelLink, Language } from "@/lib/types";

interface ChannelLinkCardProps {
  plotId: string;
  initialLinks: ChannelLink[];
}

export function ChannelLinkCard({ plotId, initialLinks }: ChannelLinkCardProps) {
  const { dict, language } = useApp();
  const [links, setLinks] = useState<ChannelLink[]>(initialLinks);
  const [channel, setChannel] = useState<ChannelKind>("telegram");
  const [phone, setPhone] = useState("");
  const [externalId, setExternalId] = useState("");
  const [linkLang, setLinkLang] = useState<Language>(language);
  const [saving, setSaving] = useState(false);

  const handleLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone.trim() || saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/channels/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plot_id: plotId,
          channel,
          phone_e164: phone.trim(),
          external_user_id: externalId.trim() || null,
          language: linkLang,
          opt_in_now: true,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { link: ChannelLink };
        setLinks((prev) => [data.link, ...prev.filter((l) => l.id !== data.link.id)]);
        setPhone("");
        setExternalId("");
      }
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (link: ChannelLink) => {
    const action = link.status === "opted_in" ? "opt-out" : "opt-in";
    const res = await fetch(`/api/channels/links/${link.id}/${action}`, { method: "POST" });
    if (res.ok) {
      const data = (await res.json()) as { link: ChannelLink };
      setLinks((prev) => prev.map((l) => (l.id === data.link.id ? data.link : l)));
    }
  };

  return (
    <section
      data-testid="channel-link-card"
      className="rounded-2xl border border-stone-200 bg-white p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-stone-900">
          <Phone className="h-4 w-4 text-emerald-700" />
          <span>{dict.channels.title}</span>
        </h2>
        <Link
          href="/admin/spend"
          data-testid="goto-admin-spend"
          className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-900 underline"
        >
          <BarChart3 className="h-3.5 w-3.5" />
          <span>{dict.channels.adminSpendLink}</span>
        </Link>
      </div>
      <p className="text-xs text-stone-600">{dict.channels.subtitle}</p>

      <form onSubmit={handleLink} className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-bold text-stone-700">
              {dict.channels.channelLabel}
            </label>
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value as ChannelKind)}
              data-testid="channel-kind-select"
              className="w-full min-h-[42px] rounded-xl border border-stone-300 bg-stone-50 px-2.5 text-sm"
            >
              <option value="telegram">Telegram (Voice)</option>
              <option value="sms">SMS (Mock)</option>
              <option value="ivr">IVR Voice Call (Mock)</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-stone-700">Language</label>
            <select
              value={linkLang}
              onChange={(e) => setLinkLang(e.target.value as Language)}
              data-testid="channel-lang-select"
              className="w-full min-h-[42px] rounded-xl border border-stone-300 bg-stone-50 px-2.5 text-sm"
            >
              <option value="am">አማርኛ (am)</option>
              <option value="om">Afaan Oromoo (om)</option>
              <option value="en">English (en)</option>
            </select>
          </div>
        </div>

        <input
          type="tel"
          required
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder={dict.channels.phoneLabel}
          data-testid="channel-phone-input"
          className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm"
        />

        {channel === "telegram" && (
          <input
            type="text"
            value={externalId}
            onChange={(e) => setExternalId(e.target.value)}
            placeholder={dict.channels.externalIdLabel}
            data-testid="channel-external-id-input"
            className="w-full min-h-[42px] rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm"
          />
        )}

        <button
          type="submit"
          disabled={saving}
          data-testid="link-channel-btn"
          className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-800 px-3 text-xs font-extrabold text-white"
        >
          <Send className="h-3.5 w-3.5" />
          <span>{saving ? dict.app.loading : dict.channels.linkBtn}</span>
        </button>
      </form>

      {links.length > 0 && (
        <div className="space-y-1.5 border-t border-stone-200 pt-2.5">
          {links.map((l) => (
            <div
              key={l.id}
              data-testid={`channel-link-row-${l.id}`}
              className="flex items-center justify-between gap-2 rounded-xl bg-stone-50 px-3 py-2 text-xs"
            >
              <div>
                <p className="font-extrabold text-stone-900">
                  {l.channel.toUpperCase()} · {l.phone_e164}
                </p>
                <p className="text-[11px] text-stone-600">
                  {l.language.toUpperCase()} ·{" "}
                  {l.status === "opted_in"
                    ? dict.channels.statusOptedIn
                    : l.status === "opted_out"
                      ? dict.channels.statusOptedOut
                      : dict.channels.statusPending}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void toggleStatus(l)}
                data-testid={`toggle-opt-${l.id}`}
                className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold ${
                  l.status === "opted_in"
                    ? "border-rose-300 bg-rose-50 text-rose-800"
                    : "border-emerald-300 bg-emerald-50 text-emerald-800"
                }`}
              >
                {l.status === "opted_in" ? (
                  <>
                    <XCircle className="h-3.5 w-3.5" />
                    <span>{dict.channels.optOutBtn}</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{dict.channels.optInBtn}</span>
                  </>
                )}
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
