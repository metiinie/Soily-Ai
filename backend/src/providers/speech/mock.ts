import type { Language } from "../../types";
import { buildSyntheticWavTone } from "./audio-convert";
import type { SpeechProvider, SynthesisResult, TranscriptionResult } from "./types";

const MOCK_TRANSCRIPTS: Record<Language, Record<string, string>> = {
  en: {
    last_crop: "Tef",
    inputs_used: "NPS at planting and some compost",
    problems: "Slight waterlogging after heavy rain",
    explain: "Why did you recommend this crop?",
    harvest: "12 quintals, 4500 ETB cost, 5200 ETB price",
  },
  am: {
    last_crop: "ጤፍ",
    inputs_used: "NPS እና የተፈጥሮ ማዳበሪያ",
    problems: "ዝናብ ሲበዛ ውሃ ይቆማል",
    explain: "ይህ ሰብል ለምን ተመረጠ?",
    harvest: "12 ኩንታል፣ 4500 ብር ወጪ፣ 5200 ብር ዋጋ",
  },
  om: {
    last_crop: "Xaafii",
    inputs_used: "Xaa'oo NPS fi kompoostii",
    problems: "Yeroo bokkaa bishaan ni dhaabbata",
    explain: "Midhaan kun maaliif filatame?",
    harvest: "Kuntaala 12, baasii 4500, gatii 5200",
  },
};

export class MockSpeechProvider implements SpeechProvider {
  readonly name = "mock-speech";

  isConfigured(): boolean {
    return true;
  }

  async transcribe(
    _audioBuffer: Buffer,
    _mimeType: string,
    language: Language,
    hintKey = "explain"
  ): Promise<TranscriptionResult> {
    const langTable = MOCK_TRANSCRIPTS[language] || MOCK_TRANSCRIPTS.en;
    return {
      text: langTable[hintKey] || langTable.explain,
      language,
      provider: this.name,
    };
  }

  async synthesize(_text: string, _language: Language): Promise<SynthesisResult> {
    return {
      audio: buildSyntheticWavTone(550, 523.25),
      mimeType: "audio/wav",
      provider: this.name,
    };
  }
}

export class NullSpeechProvider implements SpeechProvider {
  readonly name = "none";

  isConfigured(): boolean {
    return false;
  }

  async transcribe(): Promise<TranscriptionResult> {
    throw new Error("No speech provider configured");
  }

  async synthesize(): Promise<SynthesisResult> {
    throw new Error("No speech provider configured");
  }
}


