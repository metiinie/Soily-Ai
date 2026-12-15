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
      className="flex items-center gap-2 bg-amber-100 border-b border-amber-300 px-3 py-2 text-xs font-semibold text-amber-950"
    >
      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
      <span>{dict.app.demoBanner}</span>
    </div>
  );
}
