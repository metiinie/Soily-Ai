"use client";

import type { Confidence } from "@/lib/types";
import { useApp } from "@/components/AppContext";

interface ConfidenceDotProps {
  level: Confidence;
  compact?: boolean;
  testId?: string;
}

export function ConfidenceDot({ level, compact = false, testId }: ConfidenceDotProps) {
  const { dict } = useApp();

  const color =
    level === "high"
      ? "var(--accent)"
      : level === "medium"
        ? "var(--warn)"
        : "var(--text-muted)";

  const label =
    level === "high"
      ? dict.snapshot.confidence.high
      : level === "medium"
        ? dict.snapshot.confidence.medium
        : dict.snapshot.confidence.low;

  const shortLabel = level === "high" ? "High" : level === "medium" ? "Medium" : "Low";

  return (
    <span
      data-testid={testId}
      className="inline-flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap"
      style={{ color }}
      title={label}
    >
      <span
        className="h-1.5 w-1.5 rounded-full shrink-0"
        style={{ backgroundColor: color }}
        aria-hidden="true"
      />
      <span>{compact ? shortLabel : label}</span>
    </span>
  );
}
