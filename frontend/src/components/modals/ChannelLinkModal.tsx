"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { useApp } from "@/components/AppContext";
import type { ChannelKind, ChannelLink, Language, Plot } from "@/lib/types";

interface ChannelLinkModalProps {
  plot: Plot;
  links: ChannelLink[];
  onClose: () => void;
  onUpdated: (links: ChannelLink[]) => void;
}

export function ChannelLinkModal({ plot, links, onClose, onUpdated }: ChannelLinkModalProps) {
  const { language, dict } = useApp();
  const [channel, setChannel] = useState<ChannelKind>("telegram");
  const [phone, setPhone] = useState("+251911000000");
  const [externalId, setExternalId] = useState("");
  const [optInNow, setOptInNow] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = async () => {
    const res = await fetch(`/api/channels/links?plot_id=${plot.id}`, { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { links: ChannelLink[] };
      onUpdated(data.links || []);
    }
  };

  const handleLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/channels/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plot_id: plot.id,
          channel,
          phone_e164: phone,
          external_user_id: externalId.trim() || null,
          language: (language === "am" || language === "om" ? language : "en") as Language,
          opt_in_now: optInNow,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Could not save link.");
        return;
      }
      await refresh();
      setExternalId("");
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (linkId: string, action: "opt-in" | "opt-out") => {
    await fetch(`/api/channels/links/${linkId}/${action}`, { method: "POST" });
    await refresh();
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <button type="button" onClick={onClose} className="fixed inset-0 bg-black/40 backdrop-blur-[2px]" aria-label="Close modal" />
      <div
        className="relative z-10 w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-[var(--border-strong)] shadow-2xl overflow-hidden animate-slide-up-sheet sm:animate-fade-up"
        style={{ backgroundColor: "var(--bg-elevated)", color: "var(--text-primary)" }}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <div>
            <h2 className="text-[15px] font-medium">{dict.channels.title}</h2>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>{plot.name}</p>
          </div>
          <button type="button" onClick={onClose} className="btn-ghost flex h-8 w-8 items-center justify-center rounded-full">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[80dvh] overflow-y-auto text-[13px]">
          <form onSubmit={handleLink} className="space-y-3">
            <div className="grid grid-cols-3 gap-1 rounded-xl p-1 text-[12px]" style={{ backgroundColor: "var(--bg-subtle)" }}>
              {(["telegram", "sms", "ivr"] as ChannelKind[]).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannel(ch)}
                  className="rounded-lg py-1.5 font-medium uppercase transition"
                  style={
                    channel === ch
                      ? { backgroundColor: "var(--bg-elevated)", color: "var(--text-primary)" }
                      : { color: "var(--text-secondary)" }
                  }
                >
                  {ch}
                </button>
              ))}
            </div>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+251911000000"
              className="input-minimal w-full h-10 px-3"
            />
            {channel === "telegram" && (
              <input
                type="text"
                value={externalId}
                onChange={(e) => setExternalId(e.target.value)}
                placeholder="Telegram chat ID (optional)"
                className="input-minimal w-full h-10 px-3"
              />
            )}
            <label className="flex items-center gap-2 text-[12px]" style={{ color: "var(--text-secondary)" }}>
              <input
                type="checkbox"
                checked={optInNow}
                onChange={(e) => setOptInNow(e.target.checked)}
                className="h-4 w-4"
                style={{ accentColor: "var(--accent)" }}
              />
              <span>Farmer opted in to alerts & harvest read-back</span>
            </label>
            {error && <p className="text-[12px]" style={{ color: "var(--danger)" }}>{error}</p>}
            <button type="submit" disabled={saving} className="btn-primary h-10 w-full">
              {saving ? dict.app.loading : "Link channel"}
            </button>
          </form>

          {links.length > 0 && (
            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
              {links.map((l) => (
                <div key={l.id} className="surface-subtle flex items-center justify-between gap-2 px-3 py-2.5 text-[12px]">
                  <div className="min-w-0">
                    <p className="font-medium uppercase" style={{ color: "var(--text-primary)" }}>
                      {l.channel} · <span className="normal-case tabular-nums">{l.phone_e164}</span>
                    </p>
                    <p className="text-[11px] capitalize" style={{ color: "var(--text-muted)" }}>
                      {l.status.replace("_", " ")}
                    </p>
                  </div>
                  {l.status === "opted_in" ? (
                    <button
                      type="button"
                      onClick={() => void toggleStatus(l.id, "opt-out")}
                      className="btn-outline h-8 px-3 text-[11px]"
                    >
                      Opt out
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void toggleStatus(l.id, "opt-in")}
                      className="btn-primary h-8 px-3 text-[11px]"
                    >
                      Opt in
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
