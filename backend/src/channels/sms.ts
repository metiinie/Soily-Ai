import crypto from "crypto";
import {
  limitToTwoSentences,
  type ChannelAdapter,
  type ChannelDispatchResult,
  type ChannelOutboundPayload,
} from "./types";

export class MockSmsGatewayAdapter implements ChannelAdapter {
  readonly channel = "sms" as const;
  readonly name = "mock-sms-gateway";
  readonly isMock = true;

  async sendMessage(payload: ChannelOutboundPayload): Promise<ChannelDispatchResult> {
    const shortScript = limitToTwoSentences(payload.text);
    const segments = Math.max(1, Math.ceil(shortScript.length / 160));
    return {
      channel: "sms",
      adapter: this.name,
      isMock: true,
      status: "sent",
      externalMessageId: `sms-mock-${crypto.randomUUID()}`,
      unitsUsed: segments,
      unitKind: "sms",
      deliveredText: shortScript,
      hasVoiceAudio: false,
      sentAt: new Date().toISOString(),
    };
  }
}

/**
 * Live SMS gateway placeholder: blocked unless a signed gateway agreement is explicitly
 * configured (SMS_GATEWAY_AGREEMENT=true + SMS_GATEWAY_URL).
 */
export class LiveSmsGatewayAdapter implements ChannelAdapter {
  readonly channel = "sms" as const;
  readonly name = "live-sms-gateway";
  readonly isMock = false;

  async sendMessage(payload: ChannelOutboundPayload): Promise<ChannelDispatchResult> {
    if (process.env.SMS_GATEWAY_AGREEMENT !== "true" || !process.env.SMS_GATEWAY_URL) {
      throw new Error(
        "Live SMS blocked: SMS stays on mock until a gateway agreement exists (SMS_GATEWAY_AGREEMENT=true)."
      );
    }
    const shortScript = limitToTwoSentences(payload.text);
    const res = await fetch(process.env.SMS_GATEWAY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.SMS_GATEWAY_API_KEY
          ? { Authorization: `Bearer ${process.env.SMS_GATEWAY_API_KEY}` }
          : {}),
      },
      body: JSON.stringify({ to: payload.recipient, text: shortScript }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`SMS gateway failed (${res.status})`);
    return {
      channel: "sms",
      adapter: this.name,
      isMock: false,
      status: "sent",
      externalMessageId: `sms-live-${Date.now()}`,
      unitsUsed: Math.max(1, Math.ceil(shortScript.length / 160)),
      unitKind: "sms",
      deliveredText: shortScript,
      hasVoiceAudio: false,
      sentAt: new Date().toISOString(),
    };
  }
}
