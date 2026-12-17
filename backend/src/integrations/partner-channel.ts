import type { PartnerIntegrationDescriptor } from "../types";

export interface PartnerDispatchInput {
  grantId: string;
  farmerId: string;
  partnerEmail: string;
  summaryText: string;
}

export interface PartnerDispatchResult {
  delivered: boolean;
  mode: "mock" | "documented_live";
  reference_id: string;
  partner_name: string;
  detail: string;
}

export interface PartnerChannelIntegrationAdapter {
  readonly descriptor: PartnerIntegrationDescriptor;
  sendPartnerNotice(input: PartnerDispatchInput): Promise<PartnerDispatchResult>;
}

/**
 * Mock-first partner channel adapter (simulates lender/insurer partner notification without external calls).
 */
export class MockPartnerChannelAdapter implements PartnerChannelIntegrationAdapter {
  readonly descriptor: PartnerIntegrationDescriptor = {
    adapter_kind: "partner_channel",
    name: "mock-partner-channel",
    mode: "mock",
    configured: true,
    requires_partner_docs: false,
    doc_reference: "mock://partner-channel",
    note: "Runs locally on deterministic mock with zero external credentials.",
  };

  async sendPartnerNotice(input: PartnerDispatchInput): Promise<PartnerDispatchResult> {
    return {
      delivered: true,
      mode: "mock",
      reference_id: `mock-partner-${input.grantId.slice(0, 8)}`,
      partner_name: input.partnerEmail,
      detail: `Mock partner notification prepared (${input.summaryText.slice(0, 80)})`,
    };
  }
}

/**
 * Partner-documented channel adapter. Does NOT assume any partner API schema exists until
 * the real webhook URL and documentation reference are supplied explicitly.
 */
export class DocumentedPartnerChannelAdapter implements PartnerChannelIntegrationAdapter {
  readonly descriptor: PartnerIntegrationDescriptor;
  private readonly webhookUrl: string;

  constructor(params?: { partnerName?: string; docReference?: string; webhookUrl?: string }) {
    this.webhookUrl = (params?.webhookUrl || process.env.PARTNER_CHANNEL_WEBHOOK_URL || "").trim();
    const docRef = (params?.docReference || process.env.PARTNER_CHANNEL_DOC_REF || "").trim();
    const configured = Boolean(this.webhookUrl && docRef);
    this.descriptor = {
      adapter_kind: "partner_channel",
      name: params?.partnerName || "documented-partner-channel",
      mode: "documented_live",
      configured,
      requires_partner_docs: !configured,
      doc_reference: docRef || "AWAITING_PARTNER_DOCUMENTATION",
      note: configured
        ? `Configured against partner documentation: ${docRef}`
        : "Not configured: requires partner documentation and approved endpoint URL (no API assumed).",
    };
  }

  async sendPartnerNotice(input: PartnerDispatchInput): Promise<PartnerDispatchResult> {
    if (!this.descriptor.configured) {
      throw new Error(
        "Partner channel integration requires documented endpoint contract before dispatching."
      );
    }
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (process.env.PARTNER_CHANNEL_API_KEY) {
      headers.Authorization = `Bearer ${process.env.PARTNER_CHANNEL_API_KEY}`;
    }
    const res = await fetch(this.webhookUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      throw new Error(`Partner channel webhook failed (${res.status})`);
    }
    return {
      delivered: true,
      mode: "documented_live",
      reference_id: `partner-${Date.now()}`,
      partner_name: this.descriptor.name,
      detail: "Dispatched to partner-documented webhook",
    };
  }
}

export function createPartnerChannelIntegrationAdapter(): PartnerChannelIntegrationAdapter {
  const mode = (process.env.PARTNER_CHANNEL_MODE || "mock").toLowerCase();
  if (mode === "documented_live") {
    return new DocumentedPartnerChannelAdapter();
  }
  return new MockPartnerChannelAdapter();
}
