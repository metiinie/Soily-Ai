"use client";

import { useState } from "react";
import { Flag, ThumbsDown, ThumbsUp, CheckCircle2 } from "lucide-react";
import { useApp } from "./AppContext";
import type { FeedbackScreen } from "@/lib/types";

interface AdviceFeedbackCardProps {
  plotId: string;
  screen: FeedbackScreen;
  planId?: string | null;
  messageId?: string | null;
}

export function AdviceFeedbackCard({
  plotId,
  screen,
  planId = null,
  messageId = null,
}: AdviceFeedbackCardProps) {
  const { dict, language } = useApp();
  const [helpful, setHelpful] = useState<boolean | null>(null);
  const [showReport, setShowReport] = useState(false);
  const [problemText, setProblemText] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const sendFeedback = async (nextHelpful: boolean | null, reportText: string | null) => {
    setSaving(true);
    setSaved(false);
    try {
      const res = await fetch(`/api/plots/${plotId}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          screen,
          helpful: nextHelpful,
          problem_report: reportText,
          language,
          plan_id: planId,
          message_id: messageId,
        }),
      });
      if (res.ok) {
        setSaved(true);
        if (reportText) {
          setProblemText("");
          setShowReport(false);
        }
      }
    } catch {
      // Non-blocking feedback
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      data-testid={`feedback-card-${screen}`}
      className="rounded-2xl border border-stone-200 bg-white p-3.5 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-extrabold text-stone-800">{dict.feedback.wasHelpful}</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              setHelpful(true);
              void sendFeedback(true, null);
            }}
            data-testid={`feedback-yes-${screen}`}
            className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold ${
              helpful === true
                ? "border-emerald-700 bg-emerald-700 text-white"
                : "border-stone-300 bg-stone-50 text-stone-800"
            }`}
          >
            <ThumbsUp className="h-3.5 w-3.5" />
            <span>{dict.feedback.yes}</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              setHelpful(false);
              void sendFeedback(false, null);
            }}
            data-testid={`feedback-no-${screen}`}
            className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold ${
              helpful === false
                ? "border-rose-700 bg-rose-700 text-white"
                : "border-stone-300 bg-stone-50 text-stone-800"
            }`}
          >
            <ThumbsDown className="h-3.5 w-3.5" />
            <span>{dict.feedback.no}</span>
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => setShowReport((v) => !v)}
          data-testid={`feedback-report-toggle-${screen}`}
          className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-bold text-amber-900 underline"
        >
          <Flag className="h-3.5 w-3.5" />
          <span>{dict.feedback.reportProblem}</span>
        </button>

        {saved && (
          <span
            data-testid={`feedback-saved-${screen}`}
            className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{dict.feedback.saved}</span>
          </span>
        )}
      </div>

      {showReport && (
        <div className="space-y-2 pt-1">
          <textarea
            rows={2}
            value={problemText}
            onChange={(e) => setProblemText(e.target.value)}
            placeholder={dict.feedback.problemPlaceholder}
            data-testid={`feedback-problem-input-${screen}`}
            className="w-full rounded-xl border border-stone-300 bg-stone-50 p-2.5 text-sm"
          />
          <button
            type="button"
            disabled={saving || !problemText.trim()}
            onClick={() => void sendFeedback(helpful, problemText.trim())}
            data-testid={`feedback-problem-submit-${screen}`}
            className="min-h-[44px] rounded-xl bg-stone-900 px-4 text-xs font-bold text-white disabled:opacity-50"
          >
            {dict.feedback.submit}
          </button>
        </div>
      )}
    </section>
  );
}
