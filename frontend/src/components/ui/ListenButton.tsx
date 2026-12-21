"use client";

import { useState } from "react";
import { Loader2, Square, Volume2 } from "lucide-react";
import { useApp } from "@/components/AppContext";

interface ListenButtonProps {
  text: string;
  audioUrl?: string | null;
  className?: string;
  compact?: boolean;
}

export function ListenButton({
  text,
  audioUrl,
  className = "",
  compact = false,
}: ListenButtonProps) {
  const { config, language, dict } = useApp();
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [audioEl, setAudioEl] = useState<HTMLAudioElement | null>(null);

  if (!config.speechEnabled) {
    return null;
  }

  const stop = () => {
    if (audioEl) {
      audioEl.pause();
      audioEl.currentTime = 0;
    }
    setAudioEl(null);
    setPlaying(false);
    setLoading(false);
  };

  const handleListen = async () => {
    if (playing) {
      stop();
      return;
    }
    if (loading || !text.trim()) return;
    setLoading(true);

    try {
      let urlToPlay = audioUrl || "";
      let shouldRevoke = false;

      if (!urlToPlay) {
        const res = await fetch("/api/speech/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, language }),
        });
        if (!res.ok) throw new Error("TTS failed");
        const blob = await res.blob();
        urlToPlay = URL.createObjectURL(blob);
        shouldRevoke = true;
      }

      const audio = new Audio(urlToPlay);
      setAudioEl(audio);
      audio.onended = () => {
        if (shouldRevoke) URL.revokeObjectURL(urlToPlay);
        setPlaying(false);
        setAudioEl(null);
      };
      audio.onerror = () => {
        if (shouldRevoke) URL.revokeObjectURL(urlToPlay);
        setPlaying(false);
        setAudioEl(null);
      };
      setLoading(false);
      setPlaying(true);
      await audio.play().catch(() => stop());
    } catch {
      stop();
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleListen()}
      disabled={loading}
      data-testid="listen-button"
      title={playing ? dict.register.stopRecording : dict.app.listen}
      className={`inline-flex items-center justify-center gap-1.5 rounded-full text-[12px] font-medium transition ${
        compact ? "h-7.5 px-2.5" : "min-h-[34px] px-3"
      } ${className}`}
      style={
        playing
          ? { backgroundColor: "var(--accent)", color: "var(--accent-fg)" }
          : { color: "var(--text-secondary)" }
      }
    >
      {loading ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
      ) : playing ? (
        <Square className="h-3 w-3 fill-current" aria-hidden="true" />
      ) : (
        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      <span>{playing ? dict.app.listening : dict.app.listen}</span>
    </button>
  );
}
