import crypto from "crypto";
import type {
  ChannelAdapter,
  ChannelDispatchResult,
  ChannelOutboundPayload,
} from "./types";

export class MockTelegramAdapter implements ChannelAdapter {
  readonly channel = "telegram" as const;
  readonly name = "mock-telegram";
  readonly isMock = true;

  async sendMessage(payload: ChannelOutboundPayload): Promise<ChannelDispatchResult> {
    return {
      channel: "telegram",
      adapter: this.name,
      isMock: true,
      status: "sent",
      externalMessageId: `tg-mock-${crypto.randomUUID()}`,
      unitsUsed: 1,
      unitKind: "message",
      deliveredText: payload.text,
      hasVoiceAudio: Boolean(payload.audioBuffer && payload.audioBuffer.length > 0),
      sentAt: new Date().toISOString(),
    };
  }
}

export class TelegramBotAdapter implements ChannelAdapter {
  readonly channel = "telegram" as const;
  readonly name = "telegram-bot-api";
  readonly isMock = false;

  constructor(private readonly token: string) {}

  async downloadVoiceFile(fileId: string): Promise<{ buffer: Buffer; mimeType: string }> {
    const base = `https://api.telegram.org/bot${this.token}`;
    const infoRes = await fetch(`${base}/getFile?file_id=${encodeURIComponent(fileId)}`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!infoRes.ok) throw new Error(`Telegram getFile failed (${infoRes.status})`);
    const info = (await infoRes.json()) as { ok: boolean; result?: { file_path?: string } };
    const filePath = info.result?.file_path;
    if (!filePath) throw new Error("Telegram file_path missing");

    const fileRes = await fetch(
      `https://api.telegram.org/file/bot${this.token}/${filePath}`,
      { signal: AbortSignal.timeout(15_000) }
    );
    if (!fileRes.ok) throw new Error(`Telegram voice download failed (${fileRes.status})`);
    const buf = Buffer.from(await fileRes.arrayBuffer());
    return { buffer: buf, mimeType: fileRes.headers.get("content-type") || "audio/ogg" };
  }

  async sendMessage(payload: ChannelOutboundPayload): Promise<ChannelDispatchResult> {
    const base = `https://api.telegram.org/bot${this.token}`;

    if (payload.audioBuffer && payload.audioBuffer.length > 0) {
      const form = new FormData();
      form.append("chat_id", payload.recipient);
      form.append("caption", payload.text.slice(0, 900));
      form.append(
        "voice",
        new Blob([new Uint8Array(payload.audioBuffer)], {
          type: payload.audioMimeType || "audio/wav",
        }),
        "soily-reply.wav"
      );
      const res = await fetch(`${base}/sendVoice`, {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`Telegram sendVoice failed (${res.status})`);
      const json = (await res.json()) as { result?: { message_id?: number } };
      return {
        channel: "telegram",
        adapter: this.name,
        isMock: false,
        status: "sent",
        externalMessageId: String(json.result?.message_id || Date.now()),
        unitsUsed: 1,
        unitKind: "message",
        deliveredText: payload.text,
        hasVoiceAudio: true,
        sentAt: new Date().toISOString(),
      };
    }

    const res = await fetch(`${base}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: payload.recipient, text: payload.text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Telegram sendMessage failed (${res.status})`);
    const json = (await res.json()) as { result?: { message_id?: number } };
    return {
      channel: "telegram",
      adapter: this.name,
      isMock: false,
      status: "sent",
      externalMessageId: String(json.result?.message_id || Date.now()),
      unitsUsed: 1,
      unitKind: "message",
      deliveredText: payload.text,
      hasVoiceAudio: false,
      sentAt: new Date().toISOString(),
    };
  }
}
