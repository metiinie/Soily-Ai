"use client";

import { useRef, useState } from "react";
import { Mic, Square, Loader2, Volume2, CheckCircle2 } from "lucide-react";
import { useApp } from "./AppContext";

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
  const { config, language, dict } = useApp();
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
      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg",
      ];
      const mimeType =
        preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || "";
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
        setTranscribing(true);
        try {
          const ext = blob.type.includes("mp4") ? "mp4" : "webm";
          const uploadForm = new FormData();
          uploadForm.append("file", blob, `voice-${hintKey}.${ext}`);
          const uploadRes = await fetch("/api/media/upload", {
            method: "POST",
            body: uploadForm,
          });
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
          const sttRes = await fetch("/api/speech/stt", {
            method: "POST",
            body: sttForm,
          });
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
      setMicError("Microphone unavailable. Type your answer below.");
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
    <div className="soily-card-subtle space-y-2.5 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="block text-[13px] font-extrabold text-stone-900">{label}</label>
        {recordedPath && (
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-900">
              <CheckCircle2 className="h-3 w-3" />
              <span>{dict.register.voiceRecorded}</span>
            </span>
            <button
              type="button"
              onClick={playRecorded}
              disabled={playingBack}
              className="inline-flex min-h-[30px] items-center gap-1 rounded-full border border-emerald-300 bg-white px-2.5 text-[11px] font-bold text-emerald-900 transition hover:bg-emerald-50"
            >
              <Volume2 className="h-3.5 w-3.5" />
              <span>{dict.register.playVoice}</span>
            </button>
          </div>
        )}
      </div>

      {config.speechEnabled && (
        <div className="flex items-center gap-2">
          {!recording ? (
            <button
              type="button"
              onClick={startRecording}
              disabled={transcribing}
              data-testid={testId ? `${testId}-mic` : undefined}
              className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-300/80 bg-emerald-50/90 px-3 py-2 text-xs font-extrabold text-emerald-950 transition hover:bg-emerald-100 active:scale-[0.99]"
            >
              {transcribing ? (
                <Loader2 className="h-4 w-4 animate-spin text-emerald-700" />
              ) : (
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-700 text-white">
                  <Mic className="h-3.5 w-3.5" />
                </span>
              )}
              <span>{transcribing ? dict.app.loading : dict.register.micHoldOrTap}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-3 py-2 text-xs font-extrabold text-white shadow-sm animate-pulse"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              <span>{dict.register.stopRecording}</span>
            </button>
          )}
        </div>
      )}

      {micError && <p className="text-[11px] font-semibold text-amber-800">{micError}</p>}

      <input
        type={inputType}
        step={inputType === "number" ? "any" : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder || dict.register.typeFallback}
        data-testid={testId}
        className="soily-input w-full min-h-[46px] bg-white px-3.5 py-2.5 text-sm font-medium"
      />
    </div>
  );
}
