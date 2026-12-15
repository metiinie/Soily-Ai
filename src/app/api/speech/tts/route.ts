import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { createSpeechProvider } from "@/lib/providers";

const TtsSchema = z.object({
  text: z.string().trim().min(1).max(800),
  language: z.enum(["en", "am", "om"]).default("en"),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const speech = createSpeechProvider();
  if (!speech.isConfigured()) {
    return NextResponse.json({ error: "Speech provider is not configured" }, { status: 503 });
  }

  const body = await req.json();
  const parsed = TtsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid TTS payload" }, { status: 400 });
  }

  const result = await speech.synthesize(parsed.data.text, parsed.data.language);
  return new NextResponse(new Uint8Array(result.audio), {
    status: 200,
    headers: {
      "Content-Type": result.mimeType,
      "X-Speech-Provider": result.provider,
    },
  });
}
