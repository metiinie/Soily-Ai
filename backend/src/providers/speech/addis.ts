import type { Language } from "../../types";
import { convertAudioToWavIfNeeded } from "./audio-convert";
import type { SpeechProvider, SynthesisResult, TranscriptionResult } from "./types";

const ADDIS_BASE = (process.env.ADDIS_BASE_URL || "https://api.addisassistant.com").replace(/\/$/, "");

export class AddisSpeechProvider implements SpeechProvider {
  readonly name = "addis-ai";

  isConfigured(): boolean {
    return Boolean(process.env.ADDIS_API_KEY);
  }

  async transcribe(
    audioBuffer: Buffer,
    mimeType: string,
    language: Language
  ): Promise<TranscriptionResult> {
    const apiKey = process.env.ADDIS_API_KEY;
    if (!apiKey) {
      throw new Error("ADDIS_API_KEY is not configured");
    }

    const prepared = await convertAudioToWavIfNeeded(audioBuffer, mimeType);
    const form = new FormData();
    const blob = new Blob([new Uint8Array(prepared.buffer)], { type: prepared.mimeType });
    form.append("audio", blob, `recording.${prepared.ext}`);

    const url = new URL(`${ADDIS_BASE}/api/v1/scribe/transcribe`);
    url.searchParams.set("backend", "turbo");
    url.searchParams.set("language", language);

    const res = await fetch(url.toString(), {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
      },
      body: form,
      signal: AbortSignal.timeout(25_000),
    });

    if (!res.ok) {
      throw new Error(`Addis STT failed (${res.status})`);
    }

    const json = (await res.json()) as {
      text?: string;
      transcript?: string;
      data?: { text?: string; transcript?: string };
    };
    const transcript =
      json.text || json.transcript || json.data?.text || json.data?.transcript || "";

    return {
      text: transcript.trim(),
      language,
      provider: this.name,
    };
  }

  async synthesize(text: string, language: Language): Promise<SynthesisResult> {
    const apiKey = process.env.ADDIS_API_KEY;
    if (!apiKey) {
      throw new Error("ADDIS_API_KEY is not configured");
    }

    // Addis AI focuses on Ethiopian languages (am, om); for 'en' we still call if supported or handle fallback cleanly
    const targetLang = language === "am" || language === "om" ? language : "am";

    const res = await fetch(`${ADDIS_BASE}/api/v1/audio`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
      },
      body: JSON.stringify({
        text: text.slice(0, 600),
        language: targetLang,
      }),
      signal: AbortSignal.timeout(25_000),
    });

    if (!res.ok) {
      throw new Error(`Addis TTS failed (${res.status})`);
    }

    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("audio/")) {
      const arrayBuf = await res.arrayBuffer();
      return {
        audio: Buffer.from(arrayBuf),
        mimeType: contentType,
        provider: this.name,
      };
    }

    const json = (await res.json()) as { audio?: string; data?: { audio?: string } };
    const b64 = json.audio || json.data?.audio;
    if (!b64) {
      throw new Error("Addis TTS response missing audio payload");
    }

    const cleanB64 = b64.replace(/^data:audio\/[a-z0-9]+;base64,/, "");
    return {
      audio: Buffer.from(cleanB64, "base64"),
      mimeType: "audio/wav",
      provider: this.name,
    };
  }
}


