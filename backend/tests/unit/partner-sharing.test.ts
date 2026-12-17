import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SEED_FARMERS } from "../../src/data/seed-data";
import {
  DocumentedAgronomyGuidanceAdapter,
  DocumentedPartnerChannelAdapter,
  MockAgronomyGuidanceAdapter,
  MockPartnerChannelAdapter,
} from "../../src/integrations";
import { handleApiRequest } from "../../src/router";
import {
  verifyProductionRecordSignature,
  verifyShareLinkToken,
} from "../../src/sharing/production-record";
import type { ConsentAuditLog, VerifiedProductionRecord } from "../../src/types";

describe("Phase 6 Partner Integrations & Consent-Based Data Sharing", () => {
  const origEnv = { ...process.env };
  let tmpDataDir = "";

  beforeAll(async () => {
    tmpDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "soily-sharing-"));
    process.env.SOILY_DATA_DIR = tmpDataDir;
  });

  afterAll(async () => {
    process.env = { ...origEnv };
    if (tmpDataDir) await fs.rm(tmpDataDir, { recursive: true, force: true });
  });

  it("provides mock-first integration adapters and refuses undocumented live partner endpoints without assuming an API exists", async () => {
    const mockAgro = new MockAgronomyGuidanceAdapter();
    expect(mockAgro.descriptor.configured).toBe(true);
    const pkg = await mockAgro.fetchGuidancePackage();
    expect(pkg.crops_supported.length).toBeGreaterThan(0);

    const mockChan = new MockPartnerChannelAdapter();
    expect(mockChan.descriptor.configured).toBe(true);
    const notice = await mockChan.sendPartnerNotice({
      grantId: "12345678-1234-1234-1234-123456789012",
      farmerId: "f-1",
      partnerEmail: "lender@soily.demo",
      summaryText: "Test notice",
    });
    expect(notice.delivered).toBe(true);

    const liveAgro = new DocumentedAgronomyGuidanceAdapter();
    expect(liveAgro.descriptor.requires_partner_docs).toBe(true);
    await expect(liveAgro.fetchGuidancePackage()).rejects.toThrow(/documented endpoint/i);

    const liveChan = new DocumentedPartnerChannelAdapter();
    expect(liveChan.descriptor.requires_partner_docs).toBe(true);
    await expect(
      liveChan.sendPartnerNotice({
        grantId: "12345678-1234-1234-1234-123456789012",
        farmerId: "f-1",
        partnerEmail: "lender@soily.demo",
        summaryText: "Test",
      })
    ).rejects.toThrow(/documented endpoint/i);
  });

  it("shares nothing by default, lets farmer grant/revoke lender access over scoped fields, blocks partner writes, serves expiring signed PDFs/links, and logs every access", async () => {
    // 1. Login as demo lender -> sees nothing by default and is read-only
    const lenderLogin = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "lender@soily.demo", password: "demo-password" }),
      })
    );
    expect(lenderLogin.status).toBe(200);
    const lenderCookie = (lenderLogin.headers.get("set-cookie") || "").split(";")[0];

    const emptyPartnerRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/partner/records", {
        headers: { cookie: lenderCookie },
      })
    );
    expect(emptyPartnerRes.status).toBe(200);
    const emptyPartnerJson = (await emptyPartnerRes.json()) as { records: unknown[]; count: number };
    expect(emptyPartnerJson.count).toBe(0);

    // Partner cannot access private plot endpoints or mutate data
    const blockedPlotsRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/plots", {
        headers: { cookie: lenderCookie },
      })
    );
    expect(blockedPlotsRes.status).toBe(403);

    // 2. Farmer logs in and grants lender access ONLY to plots_boundaries, seasons_crops, and yields (NOT inputs or harvest_financials)
    const farmerLogin = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "farmer@soily.demo", password: "demo-password" }),
      })
    );
    expect(farmerLogin.status).toBe(200);
    const farmerCookie = (farmerLogin.headers.get("set-cookie") || "").split(";")[0];

    const grantRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/consent-grants", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: farmerCookie },
        body: JSON.stringify({
          farmer_id: SEED_FARMERS[0].id,
          partner_email: "lender@soily.demo",
          partner_name: "Oromia Microfinance",
          partner_kind: "lender",
          scopes: ["plots_boundaries", "seasons_crops", "yields"],
          duration_days: 30,
          consent_language: "am",
          consent_confirmed: true,
          consent_text: "የተመረጡትን መረጃዎች ብቻ ለማጋራት ተስማምቻለሁ።",
        }),
      })
    );
    expect(grantRes.status).toBe(201);
    const grantJson = (await grantRes.json()) as {
      grant: { id: string; consent_language: string };
      share_token: string;
    };
    expect(grantJson.grant.consent_language).toBe("am");
    expect(verifyShareLinkToken(grantJson.share_token)?.grantId).toBe(grantJson.grant.id);

    // 3. Lender views granted records -> sees ONLY granted farmer & granted scopes (inputs and financials omitted!)
    const grantedRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/partner/records", {
        headers: { cookie: lenderCookie },
      })
    );
    expect(grantedRes.status).toBe(200);
    const grantedJson = (await grantedRes.json()) as {
      count: number;
      records: Array<{
        grant_id: string;
        verified: boolean;
        record: VerifiedProductionRecord;
      }>;
    };
    expect(grantedJson.count).toBe(1);
    const shared = grantedJson.records[0];
    expect(shared.verified).toBe(true);
    expect(verifyProductionRecordSignature(shared.record)).toBe(true);
    expect(shared.record.plots[0].geometry).toBeDefined();
    expect(shared.record.plots[0].seasons?.[0].yield_quintal).toBeTypeOf("number");
    expect(shared.record.plots[0].inputs).toBeUndefined();
    expect(shared.record.plots[0].seasons?.[0].total_cost_etb).toBeUndefined();

    // 4. Lender downloads signed PDF
    const partnerPdfRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/partner/records/${shared.grant_id}/pdf`, {
        headers: { cookie: lenderCookie },
      })
    );
    expect(partnerPdfRes.status).toBe(200);
    expect(partnerPdfRes.headers.get("content-type")).toContain("application/pdf");
    const pdfHeader = Buffer.from(await partnerPdfRes.arrayBuffer()).subarray(0, 8).toString("ascii");
    expect(pdfHeader).toBe("%PDF-1.4");

    // 5. Expiring share link works while grant is active
    const shareViewRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/share/${encodeURIComponent(grantJson.share_token)}`)
    );
    expect(shareViewRes.status).toBe(200);
    const shareJson = (await shareViewRes.json()) as {
      verified: boolean;
      record: VerifiedProductionRecord;
    };
    expect(shareJson.verified).toBe(true);
    expect(shareJson.record.plots[0].inputs).toBeUndefined();

    // 6. Farmer revokes access in one tap -> both lender portal AND expiring link stop working immediately
    const revokeRes = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/consent-grants/${grantJson.grant.id}/revoke`, {
        method: "POST",
        headers: { cookie: farmerCookie },
      })
    );
    expect(revokeRes.status).toBe(200);

    const afterRevokePartner = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/partner/records", {
        headers: { cookie: lenderCookie },
      })
    );
    const afterRevokeJson = (await afterRevokePartner.json()) as { count: number };
    expect(afterRevokeJson.count).toBe(0);

    const afterRevokePdf = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/partner/records/${shared.grant_id}/pdf`, {
        headers: { cookie: lenderCookie },
      })
    );
    expect(afterRevokePdf.status).toBe(403);

    const afterRevokeShare = await handleApiRequest(
      new Request(`http://127.0.0.1:4000/api/share/${encodeURIComponent(grantJson.share_token)}`)
    );
    expect(afterRevokeShare.status).toBe(403);

    // 7. Audit log recorded grant, view, pdf_download, link_access, and revoke
    const grantsListRes = await handleApiRequest(
      new Request("http://127.0.0.1:4000/api/consent-grants", {
        headers: { cookie: farmerCookie },
      })
    );
    expect(grantsListRes.status).toBe(200);
    const grantsListJson = (await grantsListRes.json()) as { audit_logs: ConsentAuditLog[] };
    const actions = grantsListJson.audit_logs.map((a) => a.action);
    expect(actions).toContain("grant");
    expect(actions).toContain("view");
    expect(actions).toContain("pdf_download");
    expect(actions).toContain("link_access");
    expect(actions).toContain("revoke");
  });
});
