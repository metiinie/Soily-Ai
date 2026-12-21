"use client";

import {
  CalendarPlus,
  Camera,
  FlaskConical,
  MessageCircle,
  Wheat,
} from "lucide-react";

export type ComposerActionId =
  | "harvest"
  | "activity"
  | "calibration"
  | "photo"
  | "channels";

interface ActionMenuProps {
  onSelect: (action: ComposerActionId) => void;
  onClose: () => void;
}

const ITEMS: Array<{
  id: ComposerActionId;
  label: string;
  desc: string;
  icon: typeof Wheat;
}> = [
  { id: "harvest", label: "Record harvest", desc: "Yield, cost & ETB price", icon: Wheat },
  { id: "activity", label: "Log season activity", desc: "Planting date, fertilizer, weeding", icon: CalendarPlus },
  { id: "photo", label: "Update soil photo", desc: "Indicative surface cues only", icon: Camera },
  { id: "calibration", label: "Add lab / strip soil test", desc: "Calibrate provider estimates", icon: FlaskConical },
  { id: "channels", label: "Telegram / SMS / IVR", desc: "Link phone for voice & alerts", icon: MessageCircle },
];

export function ActionMenu({ onSelect, onClose }: ActionMenuProps) {
  return (
    <>
      <button
        type="button"
        aria-label="Close actions menu"
        onClick={onClose}
        className="fixed inset-0 z-20 cursor-default"
      />
      <div
        role="menu"
        className="absolute bottom-[calc(100%+10px)] left-0 z-30 w-64 rounded-2xl border border-[var(--border-strong)] p-1.5 shadow-2xl animate-fade-up"
        style={{ backgroundColor: "var(--bg-elevated)" }}
      >
        {ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              data-testid={`composer-action-${item.id}`}
              onClick={() => {
                onClose();
                onSelect(item.id);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-[var(--bg-hover)] transition"
            >
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                style={{ backgroundColor: "var(--bg-subtle)", color: "var(--accent)" }}
              >
                <Icon className="h-4 w-4" />
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block text-[13px] font-medium text-[var(--text-primary)]">
                  {item.label}
                </span>
                <span className="block text-[11px] text-[var(--text-muted)]">{item.desc}</span>
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}
