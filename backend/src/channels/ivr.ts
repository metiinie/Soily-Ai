import crypto from "crypto";
import {
  limitToTwoSentences,
  type ChannelAdapter,
  type ChannelDispatchResult,
  type ChannelOutboundPayload,
} from "./types";

export class MockIvrGatewayAdapter implements ChannelAdapter {
  readonly channel = "ivr" as const;
  readonly name = "mock-ivr-gateway";
  readonly isMock = true;

  async sendMessage(payload: ChannelOutboundPayload): Promise<ChannelDispatchResult> {
    const shortScript = limitToTwoSentences(payload.text);
    // Estimate call minutes from spoken script length (~120 words/min, min 0.5 min)
    const words = shortScript.split(/\s+/).filter(Boolean).length;
    const minutes = Math.max(0.5, Math.round((words / 100) * 10) / 10);
    return {
      channel: "ivr",
      adapter: this.name,
      isMock: true,
      status: "sent",
      externalMessageId: `ivr-mock-${crypto.randomUUID()}`,
      unitsUsed: minutes,
      unitKind: "ivr_minute",
      deliveredText: shortScript,
      hasVoiceAudio: Boolean(payload.audioBuffer && payload.audioBuffer.length > 0),
      sentAt: new Date().toISOString(),
    };
  }
}

/**
 * Live IVR gateway placeholder: blocked unless a signed gateway agreement is explicitly
 * configured (IVR_GATEWAY_AGREEMENT=true + IVR_GATEWAY_URL).
 */
export class LiveIvrGatewayAdapter implements ChannelAdapter {
  readonly channel = "ivr" as const;
  readonly name = "live-ivr-gateway";
  readonly isMock = false;

  async sendMessage(payload: ChannelOutboundPayload): Promise<ChannelDispatchResult> {
    if (process.env.IVR_GATEWAY_AGREEMENT !== "true" || !process.env.IVR_GATEWAY_URL) {
      throw new Error(
        "Live IVR blocked: IVR stays on mock until a gateway agreement exists (IVR_GATEWAY_AGREEMENT=true)."
      );
    }
    const shortScript = limitToTwoSentences(payload.text);
    const res = await fetch(process.env.IVR_GATEWAY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.IVR_GATEWAY_API_KEY
          ? { Authorization: `Bearer ${process.env.IVR_GATEWAY_API_KEY}` }
          : {}),
      },
      body: JSON.stringify({ to: payload.recipient, script: shortScript }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`IVR gateway failed (${res.status})`);
    return {
      channel: "ivr",
      adapter: this.name,
      isMock: false,
      status: "sent",
      externalMessageId: `ivr-live-${Date.now()}`,
      unitsUsed: 1,
      unitKind: "ivr_minute",
      deliveredText: shortScript,
      hasVoiceAudio: true,
      sentAt: new Date().toISOString(),
    };
  }
}
