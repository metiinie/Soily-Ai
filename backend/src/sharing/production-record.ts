import crypto from "crypto";
import { getRulesMetadata } from "../agronomy/rules-engine";
import { buildPdfFromLines } from "../reports/season-report";
import type {
  ConsentGrant,
  ConsentScope,
  Farmer,
  HarvestRecord,
  Plot,
  SeasonActivity,
  VerifiedProductionPlotRecord,
  VerifiedProductionRecord,
} from "../types";

const RECORD_SIGNING_SECRET = (() => {
  const configured = process.env.SOILY_RECORD_SIGNING_SECRET;
  if (
    process.env.SOILY_ENV === "production" &&
    (!configured || configured === "soily-dev-record-signing-secret")
  ) {
    throw new Error(
      "SECURITY: SOILY_RECORD_SIGNING_SECRET must be set to a strong secret in production."
    );
  }
  return configured || "soily-dev-record-signing-secret";
})();

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function canonicalPayloadHash(payload: Omit<VerifiedProductionRecord, "record_hash" | "signature_hmac_sha256">): string {
  return crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

function signHash(recordHash: string): string {
  return crypto.createHmac("sha256", RECORD_SIGNING_SECRET).update(recordHash).digest("hex");
}

export function buildVerifiedProductionRecord(params: {
  farmer: Farmer;
  plots: Plot[];
  harvests: HarvestRecord[];
  activities: SeasonActivity[];
  scopes: ConsentScope[];
  grant?: ConsentGrant | null;
}): VerifiedProductionRecord {
  const { farmer, plots, harvests, activities, scopes, grant = null } = params;
  const scopeSet = new Set<ConsentScope>(scopes);

  const includeBoundaries = scopeSet.has("plots_boundaries");
  const includeSeasonsCrops = scopeSet.has("seasons_crops");
  const includeYields = scopeSet.has("yields");
  const includeInputs = scopeSet.has("inputs");
  const includeFinancials = scopeSet.has("harvest_financials");

  const plotRecords: VerifiedProductionPlotRecord[] = plots.map((p) => {
    const rec: VerifiedProductionPlotRecord = {
      plot_id: p.id,
      name: p.name,
      area_ha: p.area_ha,
    };

    if (includeBoundaries) {
      rec.geometry = p.geometry;
    }

    if (includeSeasonsCrops || includeYields || includeFinancials) {
      const plotHarvests = harvests
        .filter((h) => h.plot_id === p.id)
        .sort((a, b) => b.year - a.year || a.season.localeCompare(b.season));

      rec.seasons = plotHarvests.map((h) => {
        const entry: NonNullable<VerifiedProductionPlotRecord["seasons"]>[number] = {
          season: h.season,
          year: h.year,
          crop: includeSeasonsCrops ? h.crop : "restricted",
        };
        if (includeYields) {
          entry.yield_quintal = h.yield_quintal;
          entry.yield_q_per_ha = p.area_ha > 0 ? round2(h.yield_quintal / p.area_ha) : h.yield_quintal;
        }
        if (includeFinancials) {
          entry.total_cost_etb = h.total_cost_etb;
          entry.price_etb_per_quintal = h.price_etb_per_quintal;
          entry.revenue_etb = Math.round(h.yield_quintal * h.price_etb_per_quintal);
        }
        return entry;
      });
    }

    if (includeInputs) {
      const items: NonNullable<VerifiedProductionPlotRecord["inputs"]> = [];
      if (p.inputs_used && p.inputs_used.trim().length > 0) {
        items.push({ source: "registration", summary: p.inputs_used });
      }
      for (const act of activities.filter((a) => a.plot_id === p.id)) {
        const label = [act.activity_type, act.input_type, act.amount].filter(Boolean).join(" - ");
        if (label) {
          items.push({
            season: act.season,
            year: act.year,
            source: "activity",
            summary: label,
            date: act.activity_date,
          });
        }
      }
      rec.inputs = items;
    }

    return rec;
  });

  const now = new Date().toISOString();
  const basePayload: Omit<VerifiedProductionRecord, "record_hash" | "signature_hmac_sha256"> = {
    record_id: grant ? `rec-${grant.id.slice(0, 8)}` : `rec-${farmer.id.slice(0, 8)}`,
    grant_id: grant?.id ?? null,
    farmer_id: farmer.id,
    farmer_name: farmer.name,
    village_or_woreda: farmer.village_or_woreda,
    scopes_included: scopes,
    plots: plotRecords,
    generated_at: now,
    expires_at: grant?.expires_at ?? null,
    signed_at: now,
  };

  const record_hash = canonicalPayloadHash(basePayload);
  const signature_hmac_sha256 = signHash(record_hash);

  return {
    ...basePayload,
    record_hash,
    signature_hmac_sha256,
  };
}

export function verifyProductionRecordSignature(record: VerifiedProductionRecord): boolean {
  const { record_hash, signature_hmac_sha256, ...rest } = record;
  const expectedHash = canonicalPayloadHash(rest);
  if (expectedHash !== record_hash) return false;
  const expectedSig = signHash(expectedHash);
  const a = Buffer.from(signature_hmac_sha256);
  const b = Buffer.from(expectedSig);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function signShareLinkToken(params: { grantId: string; expiresAt: string }): string {
  const payload = JSON.stringify({ grantId: params.grantId, expiresAt: params.expiresAt });
  const b64 = Buffer.from(payload, "utf-8").toString("base64url");
  const sig = crypto.createHmac("sha256", RECORD_SIGNING_SECRET).update(b64).digest("base64url");
  return `${b64}.${sig}`;
}

export function verifyShareLinkToken(
  token: string
): { grantId: string; expiresAt: string } | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [b64, sig] = parts;
  const expected = crypto.createHmac("sha256", RECORD_SIGNING_SECRET).update(b64).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(b64, "base64url").toString("utf-8")) as {
      grantId?: string;
      expiresAt?: string;
    };
    if (!parsed.grantId || !parsed.expiresAt) return null;
    return { grantId: parsed.grantId, expiresAt: parsed.expiresAt };
  } catch {
    return null;
  }
}

export function buildFarmerProductionRecordPdf(record: VerifiedProductionRecord): Buffer {
  const rulesMeta = getRulesMetadata();
  const safetyLine = rulesMeta.validated
    ? `Agronomy Rules: ${rulesMeta.source_system} v${rulesMeta.rules_version} (VALIDATED)`
    : `NOTICE: Sample/unvalidated rules (${rulesMeta.rules_version}) active in app — record reflects farmer history only, NOT official agronomic advice.`;
  const lines: string[] = [
    safetyLine,
    `Record ID: ${record.record_id}${record.grant_id ? ` (Grant ${record.grant_id})` : ""}`,
    `Farmer: ${record.farmer_name} | Location: ${record.village_or_woreda}`,
    `Granted Scopes: ${record.scopes_included.join(", ")}`,
    `Generated: ${record.generated_at} | Expires: ${record.expires_at ?? "Direct Download"}`,
    "",
  ];

  for (const p of record.plots) {
    const geomInfo = p.geometry
      ? p.geometry.type === "Point"
        ? `Point(${p.geometry.coordinates[1].toFixed(4)}, ${p.geometry.coordinates[0].toFixed(4)})`
        : `Polygon(${p.geometry.coordinates[0]?.length ?? 0} vertices)`
      : "Boundary withheld by consent";
    lines.push(`PLOT: ${p.name} (${p.area_ha} ha) | ${geomInfo}`);

    if (p.seasons) {
      if (p.seasons.length === 0) {
        lines.push("  Seasons: None recorded yet");
      } else {
        for (const s of p.seasons) {
          const yText =
            s.yield_quintal !== undefined
              ? ` | Yield: ${s.yield_quintal} q (${s.yield_q_per_ha} q/ha)`
              : "";
          const fText =
            s.revenue_etb !== undefined
              ? ` | Cost: ${s.total_cost_etb} ETB, Rev: ${s.revenue_etb} ETB`
              : "";
          lines.push(`  - ${s.year} ${s.season} | Crop: ${s.crop}${yText}${fText}`);
        }
      }
    }

    if (p.inputs) {
      lines.push(
        `  Inputs (${p.inputs.length}): ${
          p.inputs.length > 0 ? p.inputs.map((i) => i.summary).join("; ") : "None recorded"
        }`
      );
    }
    lines.push("");
  }

  lines.push(`INTEGRITY HASH (SHA-256): ${record.record_hash}`);
  lines.push(`VERIFICATION SIG (HMAC-SHA256): ${record.signature_hmac_sha256}`);

  return buildPdfFromLines("SOILY VERIFIED FARMER PRODUCTION RECORD", lines);
}
