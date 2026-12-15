import type { Language } from "../../types";

export interface TranscriptionResult {
  text: string;
  language: Language;
  provider: string;
}

export interface SynthesisResult {
  audio: Buffer;
  mimeType: string;
  provider: string;
}

export interface SpeechProvider {
  readonly name: string;
  isConfigured(): boolean;
  transcribe(
    audioBuffer: Buffer,
    mimeType: string,
    language: Language,
    hintKey?: string
  ): Promise<TranscriptionResult>;
  synthesize(text: string, language: Language): Promise<SynthesisResult>;
}


