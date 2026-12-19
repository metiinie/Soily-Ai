"use client";

import { AlertTriangle } from "lucide-react";
import { useApp } from "./AppContext";

export function DemoGuidanceBanner({ validated }: { validated?: boolean }) {
  const { dict, config } = useApp();
  const isValidated = validated !== undefined ? validated : config.rulesValidated;
  if (isValidated) return null;

  return (
    <div
      role="status"
      data-testid="demo-guidance-banner"
      className="flex items-center gap-2 bg-amber-100/95 border-b border-amber-300/80 px-3.5 py-1.5 text-[11px] font-bold text-amber-950"
    >
      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
      <span className="leading-snug">{dict.app.demoBanner}</span>
    </div>
  );
}
