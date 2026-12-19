"use client";

import type { Confidence } from "@/lib/types";
import { useApp } from "./AppContext";

const STYLES: Record<Confidence, { pill: string; dot: string }> = {
  low: {
    pill: "bg-rose-50 text-rose-900 border-rose-200",
    dot: "bg-rose-500",
  },
  medium: {
    pill: "bg-amber-50 text-amber-950 border-amber-200",
    dot: "bg-amber-500",
  },
  high: {
    pill: "bg-emerald-50 text-emerald-900 border-emerald-200",
    dot: "bg-emerald-600",
  },
};

export function ConfidenceBadge({ confidence }: { confidence: Confidence }) {
  const { dict } = useApp();
  const label = dict.snapshot.confidence[confidence] || confidence;
  const style = STYLES[confidence] || STYLES.low;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${style.pill}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
