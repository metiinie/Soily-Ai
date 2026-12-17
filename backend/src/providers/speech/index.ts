import { withProviderResilience } from "../../monitoring/telemetry";
import { AddisSpeechProvider } from "./addis";
import { MockSpeechProvider, NullSpeechProvider } from "./mock";
import type { SpeechProvider } from "./types";

export type { SpeechProvider };

export function createSpeechProvider(): SpeechProvider {
  const mode = (process.env.SPEECH_PROVIDER || "mock").toLowerCase();
  if (mode === "none") {
    return new NullSpeechProvider();
  }
  const fallback = new MockSpeechProvider();
  let primary: SpeechProvider = fallback;
  if (mode === "addis") {
    if (!process.env.ADDIS_API_KEY) {
      return new NullSpeechProvider();
    }
    primary = new AddisSpeechProvider();
  }

  return {
    name: primary.name,
    isConfigured: () => primary.isConfigured(),
    transcribe: (audio, mimeType, language, hintKey) =>
      withProviderResilience({
        category: "speech",
        provider: primary.name,
        retries: primary === fallback ? 0 : 1,
        fn: () => primary.transcribe(audio, mimeType, language, hintKey),
        fallbackFn:
          primary === fallback
            ? undefined
            : () => fallback.transcribe(audio, mimeType, language, hintKey),
      }),
    synthesize: (text, language) =>
      withProviderResilience({
        category: "speech",
        provider: primary.name,
        retries: primary === fallback ? 0 : 1,
        fn: () => primary.synthesize(text, language),
        fallbackFn:
          primary === fallback ? undefined : () => fallback.synthesize(text, language),
      }),
  };
}


