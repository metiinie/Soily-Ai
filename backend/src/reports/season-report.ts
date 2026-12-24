import { getRulesMetadata } from "../agronomy/rules-engine";
import type { Farmer, Plot } from "../types";
import type { OrgDashboardResult, SeasonProductionRow } from "../analytics/org-analytics";

function getSafetyExportBanner(): { validated: boolean; warning: string } {
  const meta = getRulesMetadata();
  if (meta.validated) {
    return {
      validated: true,
      warning: `VALIDATED_RULES (${meta.source_system} v${meta.rules_version})`,
    };
  }
  return {
    validated: false,
    warning: `SAMPLE / NOT VALIDATED (v${meta.rules_version}) - USABILITY & RECORD-KEEPING ONLY, NOT OFFICIAL AGRONOMIC ADVICE`,
  };
}

function csvCell(v: string | number | null | undefined): string {
  const s = v === null || v === undefined ? "MISSING" : String(v);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function fmt(v: number | null | undefined, suffix = ""): string {
  if (v === null || v === undefined) return "MISSING";
  return `${v}${suffix}`;
}

function escapePdfText(line: string): string {
  return line
    .replace(/[^\x20-\x7E]/g, "?")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

/**
 * Minimal, dependency-free PDF 1.4 generator producing a valid single-page printable report.
 */
export function buildPdfFromLines(title: string, lines: string[]): Buffer {
  const allLines = [title, "=".repeat(Math.min(72, title.length)), "", ...lines].slice(0, 48);
  const contentOps: string[] = ["BT", "/F1 10 Tf", "40 760 Td", "14 TL"];
  allLines.forEach((line, idx) => {
    const escaped = escapePdfText(line.slice(0, 96));
    if (idx === 0) {
      contentOps.push(`(${escaped}) Tj`);
    } else {
      contentOps.push(`T* (${escaped}) Tj`);
    }
  });
  contentOps.push("ET");
  const stream = contentOps.join("\n");

  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(stream, "ascii")} >>\nstream\n${stream}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "ascii"));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, "ascii");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, "ascii");
}

export function buildOrgReportCsv(dash: OrgDashboardResult): string {
  const safety = getSafetyExportBanner();
  const rows: Array<Array<string | number | null>> = [
    ["section", "label", "n_plots", "area_ha", "harvest_completion_pct", "total_yield_q", "avg_yield_q_per_ha", "avg_est_q_per_ha", "cost_per_q_etb", "cost_per_ha_etb", "revenue_per_q_etb", "revenue_per_ha_etb", "rules_status"],
    [
      "notice",
      safety.warning,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      safety.validated ? "VALIDATED" : "SAMPLE_NOT_VALIDATED",
    ],
    [
      "overview",
      `${dash.organization.name} (${dash.filter.season} ${dash.filter.year})`,
      dash.overview.n,
      dash.overview.total_area_ha,
      dash.overview.harvest_completion_rate_pct,
      dash.overview.total_yield_q,
      dash.overview.avg_actual_with_est_q_per_ha,
      dash.overview.avg_estimated_q_per_ha,
      dash.overview.cost_per_quintal_etb,
      dash.overview.cost_per_ha_etb,
      dash.overview.revenue_per_quintal_etb,
      dash.overview.revenue_per_ha_etb,
      safety.validated ? "VALIDATED" : "SAMPLE_NOT_VALIDATED",
    ],
  ];

  for (const g of dash.crop_groups) {
    rows.push([
      "crop_group",
      g.crop,
      g.n,
      g.total_area_ha,
      g.harvest_completion_rate_pct,
      g.total_yield_q,
      g.avg_yield_q_per_ha,
      g.avg_estimated_q_per_ha,
      g.cost_per_quintal_etb,
      g.cost_per_ha_etb,
      g.revenue_per_quintal_etb,
      g.revenue_per_ha_etb,
    ]);
  }

  for (const p of dash.production_history) {
    rows.push([
      "season_history",
      `${p.year} ${p.season}`,
      p.n,
      p.total_area_ha,
      p.harvest_completion_rate_pct,
      p.total_yield_q,
      p.avg_yield_q_per_ha,
      p.avg_estimated_q_per_ha,
      p.cost_per_quintal_etb,
      null,
      p.revenue_per_quintal_etb,
      null,
    ]);
  }

  return "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}

export function buildOrgReportPdf(dash: OrgDashboardResult): Buffer {
  const safety = getSafetyExportBanner();
  const lines: string[] = [
    `STATUS: ${safety.warning}`,
    `Org: ${dash.organization.name} (${dash.organization.org_type})`,
    `Filter: ${dash.filter.season} ${dash.filter.year} | Role: ${dash.my_role}`,
    `Overview (n=${dash.overview.n} plots): Area=${dash.overview.total_area_ha} ha, Completion=${fmt(dash.overview.harvest_completion_rate_pct, "%")}`,
    `Yield=${fmt(dash.overview.total_yield_q, " q")} | Est vs Actual (n=${dash.overview.n_with_estimates}): Est=${fmt(dash.overview.avg_estimated_q_per_ha, " q/ha")} vs Act=${fmt(dash.overview.avg_actual_with_est_q_per_ha, " q/ha")}`,
    `Cost: ${fmt(dash.overview.cost_per_quintal_etb, " ETB/q")}, ${fmt(dash.overview.cost_per_ha_etb, " ETB/ha")} | Rev: ${fmt(dash.overview.revenue_per_quintal_etb, " ETB/q")}, ${fmt(dash.overview.revenue_per_ha_etb, " ETB/ha")}`,
    "",
    `Crop Groups (min n=${dash.min_group_size} plots):`,
  ];

  if (dash.crop_groups.length === 0) {
    lines.push("  No crop groups meet minimum n>=5 plots.");
  } else {
    for (const g of dash.crop_groups) {
      lines.push(
        `  - ${g.crop} (n=${g.n}): ${g.total_area_ha} ha, Completion=${g.harvest_completion_rate_pct}%, Yield=${fmt(g.avg_yield_q_per_ha, " q/ha")}, Est=${fmt(g.avg_estimated_q_per_ha, " q/ha")}`
      );
    }
  }
  if (dash.hidden_small_groups_count > 0) {
    lines.push(
      `  [Suppressed ${dash.hidden_small_groups_count} group(s) with <${dash.min_group_size} plots (${dash.hidden_small_groups_plots_count} plots)]`
    );
  }

  lines.push("", "Season-over-Season Production History:");
  for (const s of dash.production_history) {
    lines.push(
      `  - ${s.year} ${s.season} (n=${s.n}): Yield=${fmt(s.total_yield_q, " q")}, Avg=${fmt(s.avg_yield_q_per_ha, " q/ha")}, Net=${fmt(s.net_return_etb, " ETB")}`
    );
  }

  return buildPdfFromLines(`Soilly Organization Season Report`, lines);
}

export function buildFarmerReportCsv(
  farmer: Farmer,
  plots: Plot[],
  comparison: SeasonProductionRow[]
): string {
  const safety = getSafetyExportBanner();
  const rows: Array<Array<string | number | null>> = [
    ["farmer", "village_or_woreda", "year", "season", "n_plots", "total_area_ha", "total_yield_q", "avg_yield_q_per_ha", "avg_est_q_per_ha", "total_cost_etb", "total_revenue_etb", "net_return_etb", "rules_status"],
    [
      "NOTICE",
      safety.warning,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      safety.validated ? "VALIDATED" : "SAMPLE_NOT_VALIDATED",
    ],
  ];
  if (comparison.length === 0) {
    rows.push([
      farmer.name,
      farmer.village_or_woreda,
      null,
      null,
      plots.length,
      Math.round(plots.reduce((a, p) => a + p.area_ha, 0) * 100) / 100,
      null,
      null,
      null,
      null,
      null,
      null,
      safety.validated ? "VALIDATED" : "SAMPLE_NOT_VALIDATED",
    ]);
  } else {
    for (const s of comparison) {
      rows.push([
        farmer.name,
        farmer.village_or_woreda,
        s.year,
        s.season,
        s.n,
        s.total_area_ha,
        s.total_yield_q,
        s.avg_yield_q_per_ha,
        s.avg_estimated_q_per_ha,
        s.total_cost_etb,
        s.total_revenue_etb,
        s.net_return_etb,
        safety.validated ? "VALIDATED" : "SAMPLE_NOT_VALIDATED",
      ]);
    }
  }
  return "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}

export function buildFarmerReportPdf(
  farmer: Farmer,
  plots: Plot[],
  comparison: SeasonProductionRow[]
): Buffer {
  const safety = getSafetyExportBanner();
  const totalArea = Math.round(plots.reduce((a, p) => a + p.area_ha, 0) * 100) / 100;
  const lines: string[] = [
    `STATUS: ${safety.warning}`,
    `Farmer: ${farmer.name} (${farmer.village_or_woreda})`,
    `Plots (n=${plots.length}): Total Area=${totalArea} ha`,
    "",
    "Season-over-Season History:",
  ];
  if (comparison.length === 0) {
    lines.push("  No harvest records yet (MISSING).");
  } else {
    for (const s of comparison) {
      lines.push(
        `  - ${s.year} ${s.season} (n=${s.n}): Yield=${fmt(s.total_yield_q, " q")}, Avg=${fmt(s.avg_yield_q_per_ha, " q/ha")}, Est=${fmt(s.avg_estimated_q_per_ha, " q/ha")}, Net=${fmt(s.net_return_etb, " ETB")}`
      );
    }
  }
  return buildPdfFromLines(`Soilly Farmer Season Report`, lines);
}
