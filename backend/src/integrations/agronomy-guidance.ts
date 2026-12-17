import { getRulesMetadata, loadAgronomyRules } from "../agronomy/rules-engine";
import type { PartnerIntegrationDescriptor } from "../types";

export interface AgronomyGuidancePayload {
  source_name: string;
  mode: "mock" | "documented_live";
  validated: boolean;
  rules_version: string;
  crops_supported: string[];
  doc_reference: string;
}

export interface AgronomyGuidanceAdapter {
  readonly descriptor: PartnerIntegrationDescriptor;
  fetchGuidancePackage(): Promise<AgronomyGuidancePayload>;
}

/**
 * Mock-first adapter reading local agronomy_rules.json (with explicit validated flag).
 */
export class MockAgronomyGuidanceAdapter implements AgronomyGuidanceAdapter {
  readonly descriptor: PartnerIntegrationDescriptor = {
    adapter_kind: "agronomy_guidance",
    name: "mock-agronomy-guidance",
    mode: "mock",
    configured: true,
    requires_partner_docs: false,
    doc_reference: "backend/data/agronomy_rules.json",
    note: "Runs locally on validated/sample JSON rules with zero external keys.",
  };

  async fetchGuidancePackage(): Promise<AgronomyGuidancePayload> {
    const meta = getRulesMetadata();
    const file = loadAgronomyRules();
    return {
      source_name: meta.source_system || "SAMPLE",
      mode: "mock",
      validated: meta.validated,
      rules_version: meta.rules_version,
      crops_supported: file.crops.map((c) => c.crop),
      doc_reference: this.descriptor.doc_reference,
    };
  }
}

/**
 * Partner-documented adapter for validated agronomic guidance (e.g. HaFAS / EIAR / MoA).
 * Refuses to assume or guess any undocumented remote endpoint until real partner documentation is configured.
 */
export class DocumentedAgronomyGuidanceAdapter implements AgronomyGuidanceAdapter {
  readonly descriptor: PartnerIntegrationDescriptor;
  private readonly endpointUrl: string;

  constructor(params?: { partnerName?: string; docReference?: string; endpointUrl?: string }) {
    this.endpointUrl = (params?.endpointUrl || process.env.PARTNER_AGRONOMY_ENDPOINT || "").trim();
    const docRef = (params?.docReference || process.env.PARTNER_AGRONOMY_DOC_REF || "").trim();
    const configured = Boolean(this.endpointUrl && docRef);
    this.descriptor = {
      adapter_kind: "agronomy_guidance",
      name: params?.partnerName || "partner-agronomy-guidance",
      mode: "documented_live",
      configured,
      requires_partner_docs: !configured,
      doc_reference: docRef || "AWAITING_PARTNER_DOCUMENTATION",
      note: configured
        ? `Configured against partner documentation: ${docRef}`
        : "Not configured: waiting for partner API documentation and endpoint contract (never guessed).",
    };
  }

  async fetchGuidancePackage(): Promise<AgronomyGuidancePayload> {
    if (!this.descriptor.configured) {
      throw new Error(
        "Partner agronomy integration requires documented endpoint & contract before live calls."
      );
    }
    const res = await fetch(this.endpointUrl, { headers: { Accept: "application/json" } });
    if (!res.ok) {
      throw new Error(`Partner agronomy adapter failed (${res.status})`);
    }
    const raw = (await res.json()) as Partial<AgronomyGuidancePayload>;
    return {
      source_name: raw.source_name || this.descriptor.name,
      mode: "documented_live",
      validated: Boolean(raw.validated),
      rules_version: raw.rules_version || "unknown",
      crops_supported: Array.isArray(raw.crops_supported) ? raw.crops_supported : [],
      doc_reference: this.descriptor.doc_reference,
    };
  }
}

export function createAgronomyGuidanceAdapter(): AgronomyGuidanceAdapter {
  const mode = (process.env.PARTNER_AGRONOMY_MODE || "mock").toLowerCase();
  if (mode === "documented_live") {
    return new DocumentedAgronomyGuidanceAdapter();
  }
  return new MockAgronomyGuidanceAdapter();
}
