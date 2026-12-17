import { MockMessagingProvider } from "./mock";
import type { MessagingProvider } from "./types";

export type {
  MessagingProvider,
  OutboundMessageRequest,
  OutboundMessageResult,
} from "./types";

export function createMessagingProvider(): MessagingProvider {
  return new MockMessagingProvider();
}
