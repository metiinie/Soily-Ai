# Soilly Threat Model & Security Controls

**Scope:** Multi-organization deployment (cooperatives, unions, NGOs, lenders/insurers, development agents, farmers) running Next.js PWA + Node backend API + PostgreSQL/PostGIS/Storage (or zero-key local repository).

---

## 1. Critical Assets & Trust Boundaries

| Asset | Sensitivity | Boundary / Control |
|---|---|---|
| Provider API Keys (`ADDIS_API_KEY`, `ISDA_PASSWORD`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `TELEGRAM_BOT_TOKEN`) | Critical | Server environment only; never serialized to frontend or `/api/config` or `/api/ops/status`; redacted from structured logs (`redactSensitiveFields`). |
| Session & Record Signing Secrets (`SOILY_SESSION_SECRET`, `SOILY_RECORD_SIGNING_SECRET`) | Critical | Fail-fast enforcement when `SOILY_ENV=production`: server refuses to boot with dev defaults. |
| Farmer PII, Plot Boundaries & Harvest Financials | High | Private by default; Supabase RLS (`owner_id = auth.uid()`) + organization consent flag (`org_consent_at`) + partner consent grants (`consent_grants`). |
| Private Media (Soil photos, farmer voice recordings) | High | Private `plot-media` bucket / owner-scoped `private-media` directories verified on every read (`readPrivateFile`). |
| Agronomy & Alert Rules (`agronomy_rules.json`) | Integrity | Read-only static data validated strictly on boot (`assertValidAgronomyRules`); never auto-edited by farmer inputs or harvest logs. |

---

## 2. STRIDE Analysis & Mitigations

| Threat | Vector | Mitigation Implemented |
|---|---|---|
| **Spoofing** | Forged session cookies or tampered expiring share links | `HttpOnly` + `SameSite=Lax` HMAC-SHA256 tokens verified with `crypto.timingSafeEqual`; production startup rejects dev secrets. |
| **Tampering** | Partner modifying farmer/yield data or altering a PDF production record | `role = "partner"` receives `403` on all non-partner/write routes; verified records embed `SHA-256` payload hash + `HMAC-SHA256` signature. |
| **Repudiation** | Partner claims consent or denies viewing sensitive farmer records | Immutable `consent_audit_logs` records every `grant`, `revoke`, `view`, `pdf_download`, and `link_access` with actor email and UTC timestamp. |
| **Information Disclosure (Multi-Org)** | Organization A admin reading Organization B plots, reports, or soil photos | Org membership check + `org_consent_at` enforcement in `getOrgScopedData` / RLS; automated cross-org isolation tests (`multi-org-isolation.test.ts`). |
| **Denial of Service / Wallet Drain** | Unbounded speech/LLM/SMS requests or brute-force `/api/auth/login` / `/api/share` | Sliding-window per-client rate limiter (`checkRateLimit` returning `429 Retry-After`) + per-user/global daily quotas + ETB cost budgets. |
| **Supply Chain / Secret Leak** | Accidental commit of API keys or vulnerable packages | CI runs `scripts/secret-scan.mjs` and `npm audit --audit-level=high` on every push/PR. |

---

## 3. High-Severity Findings & Applied Fixes

1. **Finding (Fixed): Default fallback signing secrets in production (`session.ts`, `production-record.ts`)**  
   - **Risk:** If deployed with `SOILY_ENV=production` without overriding `SOILY_SESSION_SECRET` or `SOILY_RECORD_SIGNING_SECRET`, attackers could forge cookies or production certificates.  
   - **Fix:** Added explicit startup check throwing a fatal error whenever `SOILY_ENV=production` and either secret is missing or still matches the local dev literal.
2. **Finding (Fixed): Unthrottled `/api/auth/*` and `/api/share/*` endpoints (`router.ts`, `rate-limiter.ts`)**  
   - **Risk:** Credential stuffing or token enumeration bursts.  
   - **Fix:** Added sliding-window `checkRateLimit` enforcing stricter per-minute thresholds on `/api/auth/*` and `/api/share/*` with HTTP `429` + `Retry-After`.
3. **Finding (Fixed): Secret exposure in server error/telemetry logs (`telemetry.ts`)**  
   - **Risk:** Error stack or context payloads echoing API keys or auth headers.  
   - **Fix:** All structured telemetry logs run through `redactSensitiveFields()` stripping `password`, `token`, `secret`, `apiKey`, `authorization`, and `cookie`.
4. **Finding (Fixed): Missing HTTP security headers (`router.ts`)**  
   - **Risk:** MIME-sniffing or clickjacking if API payloads are rendered in untrusted frames.  
   - **Fix:** Attached `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Cache-Control: no-store` on all JSON responses.
