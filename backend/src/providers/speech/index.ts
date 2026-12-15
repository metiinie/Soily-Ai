import { AddisSpeechProvider } from "./addis";
import { MockSpeechProvider, NullSpeechProvider } from "./mock";
import type { SpeechProvider } from "./types";

export type { SpeechProvider };

export function createSpeechProvider(): SpeechProvider {
  const mode = (process.env.SPEECH_PROVIDER || "mock").toLowerCase();
  if (mode === "none") {
    return new NullSpeechProvider();
  }
  if (mode === "addis") {
    if (!process.env.ADDIS_API_KEY) {
      return new NullSpeechProvider();
    }
    return new AddisSpeechProvider();
  }
  return new MockSpeechProvider();
}


