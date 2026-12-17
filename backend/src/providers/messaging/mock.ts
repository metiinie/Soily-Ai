import crypto from "crypto";
import type { MessagingProvider, OutboundMessageRequest, OutboundMessageResult } from "./types";

export class MockMessagingProvider implements MessagingProvider {
  readonly name = "mock-messaging";

  async send(_req: OutboundMessageRequest): Promise<OutboundMessageResult> {
    return {
      provider: this.name,
      status: "sent",
      message_id: `mock-msg-${crypto.randomUUID()}`,
      sent_at: new Date().toISOString(),
    };
  }
}
