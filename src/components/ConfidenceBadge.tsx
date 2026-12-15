"use client";

import type { Confidence } from "@/lib/types";
import { useApp } from "./AppContext";

const STYLES: Record<Confidence, string> = {
  low: "bg-rose-100 text-rose-900 border-rose-300",
  medium: "bg-amber-100 text-amber-900 border-amber-300",
  high: "bg-emerald-100 text-emerald-900 border-emerald-300",
};

export function ConfidenceBadge({ confidence }: { confidence: Confidence }) {
  const { dict } = useApp();
  const label = dict.snapshot.confidence[confidence] || confidence;

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STYLES[confidence]}`}
    >
      {label}
    </span>
  );
}
