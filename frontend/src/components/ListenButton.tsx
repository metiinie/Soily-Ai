"use client";

import { useState } from "react";
import { Volume2, Loader2 } from "lucide-react";
import { useApp } from "./AppContext";

interface ListenButtonProps {
  text: string;
  audioUrl?: string | null;
  className?: string;
}

export function ListenButton({ text, audioUrl, className = "" }: ListenButtonProps) {
  const { config, language, dict } = useApp();
  const [playing, setPlaying] = useState(false);

  // Rule 4: hidden when no speech provider is configured
  if (!config.speechEnabled) {
    return null;
  }

  const handleListen = async () => {
    if (playing || !text.trim()) return;
    setPlaying(true);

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
      audio.onended = () => {
        if (shouldRevoke) URL.revokeObjectURL(urlToPlay);
        setPlaying(false);
      };
      audio.onerror = () => {
        if (shouldRevoke) URL.revokeObjectURL(urlToPlay);
        setPlaying(false);
      };
      await audio.play().catch(() => {
        setPlaying(false);
      });
    } catch {
      setPlaying(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleListen}
      disabled={playing}
      data-testid="listen-button"
      className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#1a5338] px-3.5 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#123826] active:scale-[0.97] disabled:opacity-70 ${className}`}
    >
      {playing ? (
        <Loader2 className="h-4 w-4 animate-spin text-lime-300" aria-hidden="true" />
      ) : (
        <Volume2 className="h-4 w-4 text-lime-300" aria-hidden="true" />
      )}
      <span>{playing ? dict.app.listening : dict.app.listen}</span>
    </button>
  );
}
