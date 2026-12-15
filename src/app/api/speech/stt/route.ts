import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { createSpeechProvider } from "@/lib/providers";
import type { Language } from "@/lib/types";

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const speech = createSpeechProvider();
  if (!speech.isConfigured()) {
    return NextResponse.json({ error: "Speech provider is not configured" }, { status: 503 });
  }

  const form = await req.formData();
  const audio = form.get("audio");
  const langRaw = String(form.get("language") || "en");
  const hintKey = String(form.get("hintKey") || "explain");
  const language: Language = langRaw === "am" || langRaw === "om" ? langRaw : "en";

  if (!(audio instanceof File)) {
    return NextResponse.json({ error: "Missing audio file" }, { status: 400 });
  }

  const buffer = Buffer.from(await audio.arrayBuffer());
  const result = await speech.transcribe(
    buffer,
    audio.type || "audio/webm",
    language,
    hintKey
  );

  return NextResponse.json(result);
}
