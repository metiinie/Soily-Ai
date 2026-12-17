import { withProviderResilience } from "../../monitoring/telemetry";
import type { PhotoCues } from "../../types";
import { MockVisionProvider } from "./mock";
import { sanitizePhotoCues, type VisionProvider } from "./types";

const PROMPT =
  'Inspect this topsoil photo. Return ONLY JSON with keys: "colour", "surface_condition", "erosion_signs", "confidence" ("low"|"medium"|"high"). Do NOT estimate pH, nitrogen, phosphorus, potassium, or any nutrient numbers.';

export class OpenAiVisionProvider implements VisionProvider {
  readonly name = "openai-vision";

  async analyzeSoilPhoto(imageBuffer: Buffer, mimeType: string): Promise<PhotoCues> {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) throw new Error("OPENAI_API_KEY missing");
    const baseUrl = process.env.OPENAI_BASE_URL || "https://api.openai.com/v1";
    const model = process.env.OPENAI_MODEL || "gpt-4o-mini";

    const dataUrl = `data:${mimeType};base64,${imageBuffer.toString("base64")}`;
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: PROMPT },
              { type: "image_url", image_url: { url: dataUrl } },
            ],
          },
        ],
        max_tokens: 150,
      }),
      signal: AbortSignal.timeout(20_000),
    });

    if (!res.ok) throw new Error(`OpenAI vision error (${res.status})`);
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawText = json.choices?.[0]?.message?.content || "{}";
    return sanitizePhotoCues(JSON.parse(rawText) as Partial<PhotoCues>);
  }
}

export class GeminiVisionProvider implements VisionProvider {
  readonly name = "gemini-vision";

  async analyzeSoilPhoto(imageBuffer: Buffer, mimeType: string): Promise<PhotoCues> {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error("GEMINI_API_KEY missing");
    const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: PROMPT },
                { inline_data: { mime_type: mimeType, data: imageBuffer.toString("base64") } },
              ],
            },
          ],
          generationConfig: { responseMimeType: "application/json" },
        }),
        signal: AbortSignal.timeout(20_000),
      }
    );

    if (!res.ok) throw new Error(`Gemini vision error (${res.status})`);
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
    return sanitizePhotoCues(JSON.parse(rawText) as Partial<PhotoCues>);
  }
}

export function createVisionProvider(): VisionProvider {
  const mode = (process.env.VISION_PROVIDER || "mock").toLowerCase();
  const fallback = new MockVisionProvider();
  let primary: VisionProvider = fallback;
  if (mode === "openai" && process.env.OPENAI_API_KEY) {
    primary = new OpenAiVisionProvider();
  } else if (mode === "gemini" && process.env.GEMINI_API_KEY) {
    primary = new GeminiVisionProvider();
  }

  return {
    name: primary.name,
    analyzeSoilPhoto: (imageBuffer, mimeType) =>
      withProviderResilience({
        category: "vision",
        provider: primary.name,
        retries: primary === fallback ? 0 : 1,
        fn: () => primary.analyzeSoilPhoto(imageBuffer, mimeType),
        fallbackFn:
          primary === fallback ? undefined : () => fallback.analyzeSoilPhoto(imageBuffer, mimeType),
      }),
  };
}


