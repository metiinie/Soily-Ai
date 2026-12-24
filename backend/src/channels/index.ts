import crypto from "crypto";
import type { ChannelKind } from "../types";
import { LiveIvrGatewayAdapter, MockIvrGatewayAdapter } from "./ivr";
import { LiveSmsGatewayAdapter, MockSmsGatewayAdapter } from "./sms";
import { MockTelegramAdapter, TelegramBotAdapter } from "./telegram";
import type { ChannelAdapter } from "./types";

export { limitToTwoSentences, normalizeEthiopianPhone } from "./types";
export type {
  ChannelAdapter,
  ChannelDispatchResult,
  ChannelOutboundPayload,
} from "./types";

export function safeEqualSecret(provided: string | null | undefined, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf-8");
  const b = Buffer.from(expected, "utf-8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Fails closed in production if any live channel is enabled without its required
 * gateway agreement, endpoint URL, or webhook secret.
 */
export function assertProductionChannelConfig(): void {
  if (process.env.SOILY_ENV !== "production") return;

  if ((process.env.TELEGRAM_PROVIDER || "mock").toLowerCase() === "live") {
    if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_WEBHOOK_SECRET) {
      throw new Error(
        "SECURITY: TELEGRAM_PROVIDER=live requires TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET in production."
      );
    }
  }

  if ((process.env.SMS_PROVIDER || "mock").toLowerCase() === "live") {
    if (
      process.env.SMS_GATEWAY_AGREEMENT !== "true" ||
      !process.env.SMS_GATEWAY_URL ||
      !process.env.CHANNEL_WEBHOOK_SECRET
    ) {
      throw new Error(
        "SECURITY: SMS_PROVIDER=live requires SMS_GATEWAY_AGREEMENT=true, SMS_GATEWAY_URL, and CHANNEL_WEBHOOK_SECRET in production."
      );
    }
  }

  if ((process.env.IVR_PROVIDER || "mock").toLowerCase() === "live") {
    if (
      process.env.IVR_GATEWAY_AGREEMENT !== "true" ||
      !process.env.IVR_GATEWAY_URL ||
      !process.env.CHANNEL_WEBHOOK_SECRET
    ) {
      throw new Error(
        "SECURITY: IVR_PROVIDER=live requires IVR_GATEWAY_AGREEMENT=true, IVR_GATEWAY_URL, and CHANNEL_WEBHOOK_SECRET in production."
      );
    }
  }
}

export function verifyChannelWebhookRequest(
  channel: ChannelKind,
  headers: Headers
): { allowed: true } | { allowed: false; status: 403 | 503; error: string } {
  const isProd = process.env.SOILY_ENV === "production";

  if (channel === "telegram") {
    const mode = (process.env.TELEGRAM_PROVIDER || "mock").toLowerCase();
    const secret = process.env.TELEGRAM_WEBHOOK_SECRET || "";
    if (isProd && mode === "live" && !secret) {
      return { allowed: false, status: 503, error: "Telegram webhook secret not configured" };
    }
    if (secret) {
      const provided = headers.get("x-telegram-bot-api-secret-token");
      if (!safeEqualSecret(provided, secret)) {
        return { allowed: false, status: 403, error: "Forbidden" };
      }
    }
    return { allowed: true };
  }

  // SMS / IVR remain mock-only unless a signed gateway agreement + URL exist
  const mode = (
    channel === "sms" ? process.env.SMS_PROVIDER || "mock" : process.env.IVR_PROVIDER || "mock"
  ).toLowerCase();
  const hasAgreement =
    channel === "sms"
      ? process.env.SMS_GATEWAY_AGREEMENT === "true" && Boolean(process.env.SMS_GATEWAY_URL)
      : process.env.IVR_GATEWAY_AGREEMENT === "true" && Boolean(process.env.IVR_GATEWAY_URL);

  if (isProd && (mode !== "live" || !hasAgreement)) {
    return {
      allowed: false,
      status: 503,
      error: `${channel.toUpperCase()} channel disabled until a signed gateway agreement is configured.`,
    };
  }

  const channelSecret = process.env.CHANNEL_WEBHOOK_SECRET || "";
  if (isProd && !channelSecret) {
    return { allowed: false, status: 503, error: "Channel webhook secret not configured" };
  }
  if (channelSecret) {
    const provided = headers.get("x-channel-webhook-secret");
    if (!safeEqualSecret(provided, channelSecret)) {
      return { allowed: false, status: 403, error: "Forbidden" };
    }
  }
  return { allowed: true };
}

export function createChannelAdapter(channel: ChannelKind): ChannelAdapter {
  if (channel === "telegram") {
    const mode = (process.env.TELEGRAM_PROVIDER || "mock").toLowerCase();
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (mode === "live" && token) {
      return new TelegramBotAdapter(token);
    }
    return new MockTelegramAdapter();
  }

  if (channel === "sms") {
    if (
      (process.env.SMS_PROVIDER || "mock").toLowerCase() === "live" &&
      process.env.SMS_GATEWAY_AGREEMENT === "true" &&
      process.env.SMS_GATEWAY_URL
    ) {
      return new LiveSmsGatewayAdapter();
    }
    return new MockSmsGatewayAdapter();
  }

  if (
    (process.env.IVR_PROVIDER || "mock").toLowerCase() === "live" &&
    process.env.IVR_GATEWAY_AGREEMENT === "true" &&
    process.env.IVR_GATEWAY_URL
  ) {
    return new LiveIvrGatewayAdapter();
  }
  return new MockIvrGatewayAdapter();
}
