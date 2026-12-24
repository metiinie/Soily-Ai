# Soilly Data-Protection & Consent Checklist (For Legal Review)

**Document status:** Draft for Ethiopian legal counsel review  
**Product:** Soilly — Plot-Level Agricultural Decision-Support Agent  
**Scope:** Farmer personal data, plot geospatial boundaries, harvest/financial records, partner integrations, and third-party read-only sharing (microfinance institutions, banks, insurers, cooperatives, agronomic partners).

---

## 1. Core Privacy Architecture (Technical Controls Implemented)

- [x] **Private by default:** No farmer profile, plot boundary, yield, or financial record is shared with any lender, insurer, or external integration unless an explicit `consent_grants` record exists.
- [x] **Informed consent in local language (`en`, `am`, `om`):** Consent text is displayed in the farmer's chosen language (`consent_language`) and recorded with an immutable UTC timestamp (`granted_at`) and exact wording (`consent_text`). *(Note: Amharic and Afaan Oromo translations are currently marked `NEEDS NATIVE REVIEW`.)*
- [x] **Granular scope minimization:** Farmers select individual scopes (`plots_boundaries`, `seasons_crops`, `yields`, `inputs`, `harvest_financials`). Unselected fields are stripped server-side before returning JSON or generating PDFs.
- [x] **Mandatory expiry:** Every share grant and HMAC-signed expiring share link (`expires_at`) expires automatically (default 7, 30, or 90 days).
- [x] **One-tap revocation:** Calling `POST /api/consent-grants/:id/revoke` sets `revoked_at` immediately, blocking both read-only partner portal queries and existing expiring share URLs.
- [x] **Immutable audit log (`consent_audit_logs`):** Every `grant`, `revoke`, `view`, `pdf_download`, and `link_access` logs actor identity, channel, timestamp, and scopes accessed.
- [x] **Read-only partner accounts (`role = 'partner'`):** Blocked by router middleware and local SQLite partner-scoped queries from writing any farmer/plot data or reading ungranted records.
- [x] **Integrity without altering source records:** Production records are signed (`HMAC-SHA256` over a `SHA-256` payload hash) so lenders/insurers can verify tamper-resistance without direct database write access.
- [x] **No assumed third-party APIs:** Partner guidance and partner channel adapters stay on zero-key mocks and fail loudly unless explicit partner API documentation and endpoint contracts are supplied.
- [x] **Full consent withdrawal (`DELETE /api/farmers/:id`):** Farmers/agents can erase the farmer record and cascading plot data from the Privacy screen.

---

## 2. Legal Questions for Counsel Sign-Off

1. **Ethiopian Data Protection & Banking/Insurance Rules:**
   - Does Soilly's digital consent + timestamp + audit log satisfy informed-consent requirements under the Ethiopian Personal Data Protection Proclamation (No. 1321/2024) and National Bank of Ethiopia (NBE) digital lending / microfinance KYC rules?
   - For low-literacy farmers assisted by a Development Agent (DA), is verbal consent paired with an agent-recorded digital checkbox + local-language voice confirmation legally sufficient, or is a physical/SMS OTP signature required when sharing with lenders?
2. **Retention & Right to Erasure vs. Audit Integrity:**
   - When a farmer invokes full consent withdrawal (`DELETE /api/farmers/:id`), should `consent_audit_logs` be deleted alongside farmer records (current SQL `ON DELETE CASCADE`) or retained in anonymized form for financial regulator compliance?
3. **Residency & Hosting:**
   - All farmer, plot, and consent records are stored locally in SQLite (`soily.db`). Confirm local server / backup storage residency and encryption-at-rest requirements for pilot deployments.
4. **Partner DPAs & Sub-Processors:**
   - Required standard clauses for Data Sharing Agreements with pilot lenders, insurers, cooperative unions, and Ministry/EIAR guidance partners (purpose limitation, prohibition on resale/re-sharing, breach notification SLA, deletion upon expiry/revocation).
5. **Verified Production Record Disclaimers:**
   - Confirm exact wording on signed PDFs clarifying that Soilly certifies only what was recorded in the app (including farmer-reported harvest figures and indicative remote-sensing estimates), and is not a government land title or formal credit guarantee.
