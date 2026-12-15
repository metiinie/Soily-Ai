import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getRepository } from "@/lib/data";
import { createLlmProvider, createSpeechProvider } from "@/lib/providers";
import type { Language } from "@/lib/types";

const ExplainSchema = z.object({
  question: z.string().trim().min(1).max(500),
  language: z.enum(["en", "am", "om"]).default("en"),
  withAudio: z.boolean().default(true),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const repo = getRepository();
  const plot = await repo.getPlot(user.id, id);
  if (!plot) return NextResponse.json({ error: "Plot not found" }, { status: 404 });

  const contentType = req.headers.get("content-type") || "";
  let question = "";
  let language: Language = "en";
  let withAudio = true;

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    const audio = form.get("audio");
    const langVal = String(form.get("language") || "en");
    language = langVal === "am" || langVal === "om" ? langVal : "en";
    const speech = createSpeechProvider();

    if (audio instanceof File && speech.isConfigured()) {
      const buf = Buffer.from(await audio.arrayBuffer());
      const stt = await speech.transcribe(buf, audio.type || "audio/webm", language, "explain");
      question = stt.text;
    } else {
      question = String(form.get("question") || "").trim();
    }
  } else {
    const body = await req.json();
    const parsed = ExplainSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid question" }, { status: 400 });
    }
    question = parsed.data.question;
    language = parsed.data.language;
    withAudio = parsed.data.withAudio;
  }

  if (!question) {
    return NextResponse.json({ error: "Question is required" }, { status: 400 });
  }

  const [snapshot, plan] = await Promise.all([
    repo.getLatestSnapshot(user.id, id),
    repo.getLatestPlan(user.id, id),
  ]);

  const userMsg = await repo.addMessage(user.id, {
    plot_id: id,
    role: "user",
    text: question,
    language,
  });

  const llm = createLlmProvider();
  const answerText = await llm.explainPlot({
    plot,
    snapshot,
    plan,
    language,
    question,
  });

  let audioPath: string | null = null;
  const speech = createSpeechProvider();
  if (withAudio && speech.isConfigured()) {
    try {
      const tts = await speech.synthesize(answerText, language);
      audioPath = await repo.savePrivateFile(
        user.id,
        `explain-${Date.now()}.wav`,
        tts.audio,
        tts.mimeType
      );
    } catch (err) {
      console.warn("[explain] TTS synthesis skipped:", err);
    }
  }

  const assistantMsg = await repo.addMessage(user.id, {
    plot_id: id,
    role: "assistant",
    text: answerText,
    language,
    audio_path: audioPath,
  });

  return NextResponse.json({
    userMessage: userMsg,
    assistantMessage: assistantMsg,
  });
}
