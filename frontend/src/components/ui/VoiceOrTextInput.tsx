"use client";

import { useRef, useState } from "react";
import { Check, Loader2, Mic, Square, Volume2 } from "lucide-react";
import { useApp } from "@/components/AppContext";

interface VoiceOrTextInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onAudioCaptured?: (storagePath: string, transcript: string) => void;
  hintKey?: "last_crop" | "inputs_used" | "problems" | "explain" | "harvest";
  placeholder?: string;
  inputType?: "text" | "number";
  testId?: string;
}

export function VoiceOrTextInput({
  label,
  value,
  onChange,
  onAudioCaptured,
  hintKey = "explain",
  placeholder,
  inputType = "text",
  testId,
}: VoiceOrTextInputProps) {
  const { config, language, dict, isOnline } = useApp();
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [recordedPath, setRecordedPath] = useState<string | null>(null);
  const [playingBack, setPlayingBack] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const startRecording = async () => {
    setMicError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || "";
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        setTranscribing(true);
        try {
          const ext = blob.type.includes("mp4") ? "mp4" : "webm";
          const uploadForm = new FormData();
          uploadForm.append("file", blob, `voice-${hintKey}.${ext}`);
          const uploadRes = await fetch("/api/media/upload", { method: "POST", body: uploadForm });
          let storagePath = "";
          if (uploadRes.ok) {
            const up = (await uploadRes.json()) as { storage_path: string };
            storagePath = up.storage_path;
            setRecordedPath(storagePath);
          }

          const sttForm = new FormData();
          sttForm.append("audio", blob, `voice-${hintKey}.${ext}`);
          sttForm.append("language", language);
          sttForm.append("hintKey", hintKey);
          const sttRes = await fetch("/api/speech/stt", { method: "POST", body: sttForm });
          if (sttRes.ok) {
            const data = (await sttRes.json()) as { text: string };
            if (data.text) {
              onChange(data.text);
              onAudioCaptured?.(storagePath, data.text);
            } else if (storagePath) {
              onAudioCaptured?.(storagePath, value);
            }
          }
        } catch {
          setMicError("Could not process audio. Please type below.");
        } finally {
          setTranscribing(false);
        }
      };

      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setMicError("Microphone unavailable. Type your answer.");
    }
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
    setRecording(false);
  };

  const playRecorded = () => {
    if (!recordedPath || playingBack) return;
    setPlayingBack(true);
    const audio = new Audio(`/api/media/${recordedPath}`);
    audio.onended = () => setPlayingBack(false);
    audio.onerror = () => setPlayingBack(false);
    audio.play().catch(() => setPlayingBack(false));
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-[12.5px] font-medium" style={{ color: "var(--text-primary)" }}>
          {label}
        </label>
        {recordedPath && (
          <button
            type="button"
            onClick={playRecorded}
            disabled={playingBack}
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
            style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
          >
            {playingBack ? <Volume2 className="h-3 w-3" /> : <Check className="h-3 w-3" />}
            <span>{dict.register.voiceRecorded}</span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-2">
        <input
          type={inputType}
          step={inputType === "number" ? "any" : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder || dict.register.typeFallback}
          data-testid={testId}
          className="input-minimal flex-1 min-h-[42px] px-3.5 text-[14px] tabular-nums"
        />
        {config.speechEnabled && (
          <button
            type="button"
            onClick={recording ? stopRecording : () => void startRecording()}
            disabled={!isOnline || transcribing}
            data-testid={testId ? `${testId}-mic` : undefined}
            title={
              !isOnline
                ? "Offline — type your answer below"
                : recording
                  ? dict.register.stopRecording
                  : dict.register.micHoldOrTap
            }
            aria-label={
              !isOnline
                ? "Offline — type your answer below"
                : recording
                  ? dict.register.stopRecording
                  : dict.register.micHoldOrTap
            }
            className={`flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border transition disabled:opacity-45 ${
              recording
                ? "border-rose-500 bg-rose-600 text-white animate-pulse"
                : "border-[var(--border-strong)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            }`}
            style={!recording ? { backgroundColor: "var(--bg-elevated)" } : undefined}
          >
            {transcribing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : recording ? (
              <Square className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Mic className="h-4 w-4" />
            )}
          </button>
        )}
      </div>

      {!isOnline && config.speechEnabled && (
        <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
          {dict.app.syncOffline} — {dict.register.typeFallback}
        </p>
      )}

      {micError && (
        <p className="text-[11px]" style={{ color: "var(--warn)" }}>
          {micError}
        </p>
      )}
    </div>
  );
}
