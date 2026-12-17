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
