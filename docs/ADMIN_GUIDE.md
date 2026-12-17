# Soilly Administrator & Cooperative Guide

This guide explains how cooperative admins, NGO leads, and operations staff manage Soilly across organizations, budgets, models, and partner access.

---

## 1. Organizations & Roles (`/orgs`)

- **Organization types:** `cooperative`, `union`, `ngo`.
- **Roles:**
  - `admin` / `agent`: Manage org members (`POST /api/orgs/:id/members`), view consented dashboards, and export CSV/PDF season reports (`/api/orgs/:id/report.csv`, `report.pdf`).
  - `member`: Sees **only** their own consented plots and harvests.
  - `partner` (`role: "partner"`): Strictly read-only lender/insurer accounts (`lender@soily.demo` in demo mode). Can view **only** active, unrevoked, unexpired records granted via the Consent Center (`/partner`).
- **Aggregation Privacy Guard:** Charts and crop tables on `/orgs` always display `n` (number of plots) and hide any crop group with `n < 5` plots. Missing harvest data always shows as `Missing`, never estimated/filled in.

---

## 2. Validating & Updating Agronomy Rules

- Rules live in [`backend/data/agronomy_rules.json`](../backend/data/agronomy_rules.json) (or `SOILY_RULES_PATH`).
- Keep `"validated": false` for unverified pilot rules — Soilly displays the **"Demo guidance, not validated"** banner everywhere until `"validated": true` is explicitly set after HaFAS/EIAR sign-off.
- The backend fails loudly on startup if a rules file is invalid or sets `"validated": true` while any rule still has `"status": "SAMPLE"`.

---

## 3. Monitoring, Spend Caps & Model Governance

- **`/ops` (Operations & Reliability Dashboard):**
  - Check API uptime, per-provider latency (`avg` / `p95` ms), failure rates, active team alerts, and daily/monthly ETB cost budget utilization.
- **`/admin/spend` (Channel & Speech Spend):**
  - Monitor daily `speech`, `llm`, `sms`, and `ivr_minutes` usage against daily caps and view recent channel logs.
- **`/learning` (Yield Model Evaluation & Baseline Switch):**
  - View Baseline (`baseline-crop-avg-v1`) vs Explainable (`yield-explainable-v1`) error on held-out plots.
  - Minimum shipping gate: `2+` seasons, `30+` plots/crop, `10+` held-out plots, and lower MAE/RMSE than baseline. Use **Switch back to Baseline** anytime if model quality degrades.

---

## 4. Consent Center & Partner Sharing (`/consent` & `/privacy`)

- **Default state:** Nothing is shared with lenders, insurers, or partners by default.
- Farmers choose exact scopes (`plots_boundaries`, `seasons_crops`, `yields`, `inputs`, `harvest_financials`), partner recipient, and expiry (`7 / 30 / 90` days) in their language (`en`, `am`, `om`), and can revoke in one tap or withdraw full consent on `/privacy`.
- Every `grant`, `revoke`, `view`, `pdf_download`, and `link_access` is permanently logged in `consent_audit_logs`.
