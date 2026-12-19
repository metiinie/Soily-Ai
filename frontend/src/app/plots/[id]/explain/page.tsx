"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Loader2, Mic, Send, Sparkles, Sprout, Square } from "lucide-react";
import { AdviceFeedbackCard } from "@/components/AdviceFeedbackCard";
import { useApp } from "@/components/AppContext";
import { ListenButton } from "@/components/ListenButton";
import type { Plot, PlotEvent, PlotMessage } from "@/lib/types";

export default function ExplainPage() {
  const { id } = useParams<{ id: string }>();
  const { dict, language, config } = useApp();
  const router = useRouter();

  const [plot, setPlot] = useState<Plot | null>(null);
  const [messages, setMessages] = useState<PlotMessage[]>([]);
  const [focusedAlert, setFocusedAlert] = useState<PlotEvent | null>(null);
  const [alertId, setAlertId] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    const queryAlertId =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("alertId")
        : null;
    setAlertId(queryAlertId);

    fetch(`/api/plots/${id}`, { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as {
            plot: Plot;
            messages: PlotMessage[];
            events?: PlotEvent[];
          };
          setPlot(data.plot);
          setMessages(data.messages || []);
          if (queryAlertId && data.events) {
            setFocusedAlert(data.events.find((e) => e.id === queryAlertId) || null);
          }
        }
      })
      .catch(() => {});
  }, [id, router]);

  const askText = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setError(null);
    setQuestion("");

    try {
      const res = await fetch(`/api/plots/${id}/explain`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          language,
          withAudio: true,
          ...(alertId ? { alertId } : {}),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          userMessage: PlotMessage;
          assistantMessage: PlotMessage;
        };
        setMessages((prev) => [...prev, data.userMessage, data.assistantMessage]);
      } else {
        setError("Could not get an answer. Please try again.");
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSending(false);
    }
  };

  const toggleMic = async () => {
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
        setSending(true);
        try {
          const form = new FormData();
          form.append("audio", blob, blob.type.includes("mp4") ? "q.mp4" : "q.webm");
          form.append("language", language);
          if (alertId) form.append("alertId", alertId);
          const res = await fetch(`/api/plots/${id}/explain`, {
            method: "POST",
            body: form,
          });
          if (res.ok) {
            const data = (await res.json()) as {
              userMessage: PlotMessage;
              assistantMessage: PlotMessage;
            };
            setMessages((prev) => [...prev, data.userMessage, data.assistantMessage]);
          }
        } finally {
          setSending(false);
        }
      };

      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      // Mic unavailable; user can tap quick chips or type
    }
  };

  const lastAssistantMsg = [...messages].reverse().find((m) => m.role === "assistant");

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Link
          href={`/plots/${id}`}
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#e5dfd0] bg-white text-stone-700 shadow-2xs transition hover:bg-stone-50"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-lg font-extrabold tracking-tight text-stone-900">
            {dict.explain.title}
          </h1>
          <p className="truncate text-xs font-semibold text-[#1a5338]">{plot?.name || ""}</p>
        </div>
      </div>

      <p className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 px-3.5 py-2.5 text-xs font-medium text-emerald-950">
        {dict.explain.subtitle}
      </p>

      {focusedAlert && (
        <div
          data-testid="focused-alert-banner"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs space-y-2 shadow-2xs"
        >
          <p className="font-extrabold text-amber-950">{focusedAlert.title}</p>
          <p className="text-stone-700 leading-relaxed">{focusedAlert.message}</p>
          <button
            type="button"
            onClick={() => void askText(dict.watch.whyAlert)}
            disabled={sending}
            data-testid="ask-why-alert-btn"
            className="min-h-[38px] rounded-xl bg-amber-800 px-3.5 text-xs font-bold text-white"
          >
            {dict.watch.whyAlert}
          </button>
        </div>
      )}

      {/* Quick-question chips (always work in text without a mic) */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => askText(dict.explain.quickChips.whyCrop)}
          disabled={sending}
          data-testid="chip-why-crop"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-emerald-300 bg-white px-3.5 py-1.5 text-xs font-extrabold text-[#123826] shadow-2xs transition hover:bg-emerald-50 active:scale-[0.98]"
        >
          <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
          <span>{dict.explain.quickChips.whyCrop}</span>
        </button>
        <button
          type="button"
          onClick={() => askText(dict.explain.quickChips.soilMean)}
          disabled={sending}
          data-testid="chip-soil-mean"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-emerald-300 bg-white px-3.5 py-1.5 text-xs font-extrabold text-[#123826] shadow-2xs transition hover:bg-emerald-50 active:scale-[0.98]"
        >
          <Sprout className="h-3.5 w-3.5 text-emerald-700" />
          <span>{dict.explain.quickChips.soilMean}</span>
        </button>
        <button
          type="button"
          onClick={() => askText(dict.explain.quickChips.harvestSummary)}
          disabled={sending}
          data-testid="chip-harvest-summary"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-xs font-extrabold text-amber-950 shadow-2xs transition hover:bg-amber-100 active:scale-[0.98]"
        >
          <span>{dict.explain.quickChips.harvestSummary}</span>
        </button>
      </div>

      {/* Transcript & Playback */}
      <div
        data-testid="explain-messages"
        className="soily-card space-y-3 p-4 min-h-[240px]"
      >
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center space-y-2">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
              <Sprout className="h-5 w-5" />
            </div>
            <p className="max-w-xs text-xs font-medium text-stone-500">{dict.explain.emptyChat}</p>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              data-testid={`msg-${m.role}`}
              className={`rounded-2xl p-3.5 text-sm ${
                m.role === "user"
                  ? "ml-8 rounded-br-sm bg-gradient-to-br from-[#123826] to-[#1a5338] text-white shadow-xs"
                  : "mr-4 rounded-bl-sm border border-[#e5dfd0] bg-[#faf8f3] text-stone-900 space-y-2.5"
              }`}
            >
              {m.role === "assistant" && (
                <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-[#1a5338]">
                  <Sprout className="h-3.5 w-3.5" />
                  <span>{dict.app.name}</span>
                </div>
              )}
              <p className="leading-relaxed">{m.text}</p>
              {m.role === "assistant" && (
                <ListenButton
                  text={m.text}
                  audioUrl={m.audio_path ? `/api/media/${m.audio_path}` : null}
                />
              )}
            </div>
          ))
        )}

        {sending && (
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-[#123826]">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>{dict.app.loading}</span>
          </div>
        )}
        {error && (
          <p role="alert" className="rounded-xl bg-rose-100 p-2.5 text-xs font-semibold text-rose-900">
            {error}
          </p>
        )}
      </div>

      {/* Voice Mic + Text Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void askText(question);
        }}
        className="soily-card space-y-2.5 p-3.5"
      >
        {config.speechEnabled && (
          <button
            type="button"
            onClick={toggleMic}
            disabled={sending}
            data-testid="explain-mic-btn"
            className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl font-extrabold text-xs transition ${
              recording
                ? "bg-rose-600 text-white animate-pulse"
                : "border border-emerald-300 bg-emerald-50 text-[#123826] hover:bg-emerald-100"
            }`}
          >
            {recording ? (
              <Square className="h-4 w-4 fill-current" />
            ) : (
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1a5338] text-white">
                <Mic className="h-3.5 w-3.5" />
              </span>
            )}
            <span>{recording ? dict.register.stopRecording : dict.explain.micPrompt}</span>
          </button>
        )}

        <div className="flex gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={dict.explain.inputPlaceholder}
            data-testid="explain-input"
            className="soily-input flex-1 min-h-[48px] px-3.5 text-sm font-medium"
          />
          <button
            type="submit"
            disabled={sending || !question.trim()}
            data-testid="explain-send-btn"
            className="flex min-h-[48px] min-w-[52px] items-center justify-center rounded-xl bg-[#1a5338] px-3 text-white shadow-xs transition hover:bg-[#123826] disabled:opacity-45"
            aria-label={dict.explain.send}
          >
            <Send className="h-4.5 w-4.5" />
          </button>
        </div>
      </form>

      <AdviceFeedbackCard
        plotId={id}
        screen="explain"
        messageId={lastAssistantMsg?.id ?? null}
      />
    </div>
  );
}
