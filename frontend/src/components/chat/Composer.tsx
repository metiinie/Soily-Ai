"use client";

import { useRef, useState } from "react";
import { ArrowUp, Loader2, Mic, Plus, Square } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { ActionMenu, type ComposerActionId } from "./ActionMenu";

interface ComposerProps {
  placeholder?: string;
  busy?: boolean;
  disabled?: boolean;
  variant?: "docked" | "hero";
  onSendText: (text: string) => Promise<void> | void;
  onSendVoice?: (audioBlob: Blob) => Promise<void> | void;
  onAction?: (action: ComposerActionId) => void;
  showActionMenu?: boolean;
  quickChips?: Array<{ label: string; testId?: string; onClick: () => void }>;
  footnote?: string | null;
}

export function Composer({
  placeholder,
  busy = false,
  disabled = false,
  variant = "docked",
  onSendText,
  onSendVoice,
  onAction,
  showActionMenu = false,
  quickChips = [],
  footnote,
}: ComposerProps) {
  const { config, dict } = useApp();
  const [text, setText] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const submit = async () => {
    const trimmed = text.trim();
    if (!trimmed || busy || disabled) return;
    setText("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    await onSendText(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void submit();
    }
  };

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setText(e.target.value);
    const el = e.target;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  };

  const toggleMic = async () => {
    if (!onSendVoice) return;
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferred = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
      const mimeType = preferred.find((t) => MediaRecorder.isTypeSupported(t)) || "";
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        await onSendVoice(blob);
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      // Mic unavailable; fall back to typed composer
    }
  };

  const defaultFootnote = !config.rulesValidated
    ? dict.app.demoBanner
    : "Soilly uses recorded plot data and validated rules only.";

  const inner = (
    <div className="mx-auto w-full max-w-[740px] space-y-2.5">
      {quickChips.length > 0 && variant === "docked" && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-1">
          {quickChips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              disabled={busy || disabled}
              data-testid={chip.testId}
              onClick={chip.onClick}
              className="pill-chip shrink-0 px-3 py-1.5 text-[12px] font-medium disabled:opacity-45"
            >
              {chip.label}
            </button>
          ))}
        </div>
      )}

      {/* Claude-style plush 2-line composer */}
      <div className="relative surface-composer px-3.5 pt-3 pb-2.5">
        {menuOpen && onAction && (
          <ActionMenu onSelect={onAction} onClose={() => setMenuOpen(false)} />
        )}

        <textarea
          ref={textareaRef}
          rows={variant === "hero" ? 2 : 1}
          value={text}
          onChange={handleInput}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          placeholder={placeholder || dict.explain.inputPlaceholder}
          data-testid="explain-input"
          className="w-full resize-none bg-transparent px-1 text-[15.5px] leading-[1.55] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none max-h-[180px]"
        />

        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {showActionMenu && onAction && (
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label="Add plot data or action"
                data-testid="composer-plus-btn"
                className="btn-ghost flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-subtle)]"
              >
                <Plus
                  className={`h-4 w-4 transition-transform ${menuOpen ? "rotate-45" : ""}`}
                />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {config.speechEnabled && onSendVoice && (
              <button
                type="button"
                onClick={() => void toggleMic()}
                disabled={busy || disabled}
                data-testid="explain-mic-btn"
                title={recording ? dict.register.stopRecording : dict.explain.micPrompt}
                aria-label={recording ? dict.register.stopRecording : dict.explain.micPrompt}
                className={`flex h-8.5 w-8.5 items-center justify-center rounded-full transition ${
                  recording
                    ? "bg-rose-600 text-white animate-pulse"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                {recording ? (
                  <Square className="h-3.5 w-3.5 fill-current" />
                ) : (
                  <Mic className="h-4.5 w-4.5" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => void submit()}
              disabled={busy || disabled || !text.trim()}
              data-testid="explain-send-btn"
              aria-label={dict.explain.send}
              className="flex h-8.5 w-8.5 items-center justify-center rounded-full transition disabled:opacity-30"
              style={{
                backgroundColor: text.trim() || busy ? "var(--accent)" : "var(--bg-active)",
                color: text.trim() || busy ? "var(--accent-fg)" : "var(--text-muted)",
              }}
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowUp className="h-4 w-4" strokeWidth={2.25} />
              )}
            </button>
          </div>
        </div>
      </div>

      {footnote !== null && (
        <p className="text-center text-[11px] text-[var(--text-muted)] px-2">
          {footnote || defaultFootnote}
        </p>
      )}
    </div>
  );

  if (variant === "hero") return inner;

  return (
    <div
      className="shrink-0 w-full px-3 sm:px-6 pb-3.5 pt-2"
      style={{
        background:
          "linear-gradient(to top, var(--bg-canvas) 65%, transparent)",
      }}
    >
      {inner}
    </div>
  );
}
