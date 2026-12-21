"use client";

import { useState } from "react";
import { Flag, Sprout, ThumbsDown, ThumbsUp } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { ListenButton } from "@/components/ui/ListenButton";
import type { FeedbackScreen, PlotMessage } from "@/lib/types";

interface MessageBubbleProps {
  message: PlotMessage;
  plotId?: string;
  screen?: FeedbackScreen;
  showActions?: boolean;
}

export function MessageBubble({
  message,
  plotId,
  screen = "explain",
  showActions = true,
}: MessageBubbleProps) {
  const { language, dict } = useApp();
  const [rating, setRating] = useState<boolean | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportText, setReportText] = useState("");
  const [reportSaved, setReportSaved] = useState(false);

  const sendFeedback = async (helpful: boolean | null, problem_report?: string) => {
    if (!plotId) return;
    try {
      const res = await fetch(`/api/plots/${plotId}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          screen,
          helpful,
          problem_report: problem_report || null,
          language,
          message_id: message.id,
        }),
      });
      if (res.ok) {
        if (helpful !== null) setRating(helpful);
        if (problem_report) {
          setReportSaved(true);
          setReportOpen(false);
          setReportText("");
        }
      }
    } catch {
      // Quietly ignore transient network failure
    }
  };

  if (message.role === "user") {
    return (
      <div data-testid="msg-user" className="flex justify-end animate-fade-up">
        <div
          className="max-w-[82%] sm:max-w-[72%] rounded-[22px] px-4.5 py-2.5 text-[15.5px] leading-[1.6] whitespace-pre-wrap"
          style={{
            backgroundColor: "var(--bg-user-msg)",
            color: "var(--text-primary)",
          }}
        >
          {message.text}
        </div>
      </div>
    );
  }

  return (
    <div data-testid="msg-assistant" className="group space-y-2.5 animate-fade-up">
      <div className="flex items-start gap-3">
        <span
          className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
          style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
          aria-hidden="true"
        >
          <Sprout className="h-3.5 w-3.5" />
        </span>

        <div className="min-w-0 flex-1 space-y-2">
          <div
            className="text-[15.5px] leading-[1.72] whitespace-pre-wrap"
            style={{ color: "var(--text-primary)" }}
          >
            {message.text}
          </div>

          {showActions && (
            <div className="flex flex-wrap items-center gap-0.5 pt-0.5 opacity-80 sm:opacity-65 sm:group-hover:opacity-100 transition-opacity">
              <ListenButton
                compact
                text={message.text}
                audioUrl={message.audio_path ? `/api/media/${message.audio_path}` : null}
              />

              {plotId && (
                <>
                  <button
                    type="button"
                    onClick={() => void sendFeedback(true)}
                    aria-label={dict.feedback.yes}
                    title={dict.feedback.yes}
                    data-testid={`feedback-yes-${message.id}`}
                    className="btn-ghost flex h-7.5 w-7.5 items-center justify-center rounded-full"
                    style={
                      rating === true
                        ? { backgroundColor: "var(--accent-soft)", color: "var(--accent)" }
                        : undefined
                    }
                  >
                    <ThumbsUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void sendFeedback(false)}
                    aria-label={dict.feedback.no}
                    title={dict.feedback.no}
                    data-testid={`feedback-no-${message.id}`}
                    className="btn-ghost flex h-7.5 w-7.5 items-center justify-center rounded-full"
                    style={
                      rating === false
                        ? { backgroundColor: "var(--danger-soft)", color: "var(--danger)" }
                        : undefined
                    }
                  >
                    <ThumbsDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportOpen((v) => !v)}
                    aria-label={dict.feedback.reportProblem}
                    title={dict.feedback.reportProblem}
                    className="btn-ghost flex h-7.5 w-7.5 items-center justify-center rounded-full"
                  >
                    <Flag className="h-3 w-3" />
                  </button>
                  {reportSaved && (
                    <span className="ml-1 text-[11px]" style={{ color: "var(--accent)" }}>
                      {dict.feedback.saved}
                    </span>
                  )}
                </>
              )}
            </div>
          )}

          {reportOpen && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (reportText.trim()) void sendFeedback(false, reportText.trim());
              }}
              className="flex items-center gap-2 pt-1 max-w-md"
            >
              <input
                type="text"
                value={reportText}
                onChange={(e) => setReportText(e.target.value)}
                placeholder={dict.feedback.problemPlaceholder}
                className="input-minimal flex-1 h-8.5 px-3 text-[12.5px]"
              />
              <button type="submit" className="btn-primary h-8.5 px-3.5 text-[12px]">
                {dict.app.save}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
