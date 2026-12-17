import type { Language } from "../../types";

export interface OutboundMessageRequest {
  recipient: string;
  body: string;
  language: Language;
  channel: "sms" | "voice" | "in_app" | "push";
}

export interface OutboundMessageResult {
  provider: string;
  status: "queued" | "sent";
  message_id: string;
  sent_at: string;
}

export interface MessagingProvider {
  readonly name: string;
  send(req: OutboundMessageRequest): Promise<OutboundMessageResult>;
}
