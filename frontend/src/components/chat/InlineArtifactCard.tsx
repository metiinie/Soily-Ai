"use client";

import {
  ArrowUpRight,
  CloudRain,
  FlaskConical,
  MapPin,
  Sprout,
  Wheat,
} from "lucide-react";

export type ArtifactTabId = "map" | "soil" | "plan" | "watch" | "harvest";

interface InlineArtifactCardProps {
  kind: ArtifactTabId;
  title: string;
  subtitle: string;
  meta?: string;
  badge?: string;
  badgeTone?: "neutral" | "warn" | "ok";
  onOpen: () => void;
  testId?: string;
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
}

const ICONS = {
  map: MapPin,
  soil: FlaskConical,
  plan: Sprout,
  watch: CloudRain,
  harvest: Wheat,
};

export function InlineArtifactCard({
  kind,
  title,
  subtitle,
  meta,
  badge,
  badgeTone = "neutral",
  onOpen,
  testId,
  secondaryAction,
}: InlineArtifactCardProps) {
  const Icon = ICONS[kind];

  const badgeColors =
    badgeTone === "warn"
      ? { backgroundColor: "var(--warn-soft)", color: "var(--warn)" }
      : badgeTone === "ok"
        ? { backgroundColor: "var(--accent-soft)", color: "var(--accent)" }
        : { backgroundColor: "var(--bg-subtle)", color: "var(--text-secondary)" };

  return (
    <div
      data-testid={testId}
      className="group flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] px-4 py-3.5 hover:border-[var(--border-strong)] transition"
      style={{ backgroundColor: "var(--bg-elevated)" }}
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
      >
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
        >
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1 leading-snug space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-[14.5px] font-semibold text-[var(--text-primary)]">
              {title}
            </span>
            {badge && (
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                style={badgeColors}
              >
                {badge}
              </span>
            )}
          </div>
          <p className="truncate text-[13px] text-[var(--text-secondary)] tabular-nums">
            {subtitle}
          </p>
          {meta && (
            <p className="truncate text-[12px] text-[var(--text-muted)] tabular-nums">{meta}</p>
          )}
        </div>
      </button>

      <div className="flex shrink-0 items-center gap-1">
        {secondaryAction && (
          <button
            type="button"
            onClick={secondaryAction.onClick}
            className="pill-chip px-2.5 py-1 text-[11px] font-medium"
          >
            {secondaryAction.label}
          </button>
        )}
        <button
          type="button"
          onClick={onOpen}
          aria-label={`Open ${title}`}
          className="btn-ghost flex h-7 w-7 items-center justify-center rounded-full"
        >
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
