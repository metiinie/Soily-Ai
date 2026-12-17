import type { ChannelKind, Language } from "../types";

export interface ChannelOutboundPayload {
  recipient: string;
  text: string;
  language: Language;
  audioBuffer?: Buffer;
  audioMimeType?: string;
}

export interface ChannelDispatchResult {
  channel: ChannelKind;
  adapter: string;
  isMock: boolean;
  status: "sent" | "failed";
  externalMessageId: string;
  unitsUsed: number;
  unitKind: "message" | "sms" | "ivr_minute";
  deliveredText: string;
  hasVoiceAudio: boolean;
  sentAt: string;
}

export interface ChannelAdapter {
  readonly channel: ChannelKind;
  readonly name: string;
  readonly isMock: boolean;
  sendMessage(payload: ChannelOutboundPayload): Promise<ChannelDispatchResult>;
}

/**
 * Enforce at most two sentences for SMS and IVR scripts (supports ASCII '.', '!', '?' and Amharic '።').
 */
export function limitToTwoSentences(text: string): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  const parts = cleaned
    .split(/(?<=[.!?።])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length <= 2) return cleaned;
  return parts.slice(0, 2).join(" ");
}

export function normalizeEthiopianPhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) return digits;
  if (digits.startsWith("251") && digits.length >= 12) return `+${digits}`;
  if (digits.startsWith("0") && digits.length >= 10) return `+251${digits.slice(1)}`;
  if (digits.startsWith("9") && digits.length === 9) return `+251${digits}`;
  return digits.startsWith("+") ? digits : `+${digits}`;
}
