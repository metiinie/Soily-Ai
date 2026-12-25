# Soilly — Pilot Release Evidence & Gate Sign-Off

**Roadmap:** [`docs/PILOT_READINESS_PLAN.md`](PILOT_READINESS_PLAN.md)  
**Target Release:** Supervised usability pilot (local SQLite `soily.db`, `validated: false` sample lock)  
**Overall Readiness Status:** **NOT PILOT-READY (Phase 1 complete & green on CI `dce743b`; physical Android testing, native/legal approvals, live provider scoring, and host provisioning in Phases 2–5 remain open)**

---

## 1. Gate Status Overview

| Gate | Scope | Current Status | Blocking / Next Action |
|---|---|---|---|
| **Gate A** — Architecture & Security | SQLite active, atomic registration/harvest/idempotency transactions, consent metadata (`version`/`purpose`/`at`/`actor`), cross-org denial, webhook fail-closed & replay protection, AES-256-GCM backup/restore | **PARTIAL** | Engineering controls verified locally (`backend` tests + Playwright cross-org & encrypted backup/restore reopen E2E); persistent encrypted volume, TLS, and OS permissions (`0700`/`0600`) on target pilot host (`OPS-02`) remain open |
| **Gate B** — Quality & CI | Backend build/unit suite, frontend lint/typecheck/build, `i18n:audit`, `deploy/validate-deploy.sh`, port-isolated headless Chromium E2E | **PASS (CI Verified)** | GitHub Actions CI passed (`https://github.com/metiinie/Soily-Ai/actions/runs/51833683664`) on commit `dce743b` (**18/18** backend files `63/63` tests, clean-checkout backup/restore & load test, smoke test, lint, typecheck, build, **8/8** 360px Chromium E2E specs in `15.7s`) |
| **Gate C** — Mobile & Offline | `360px` demo/not-validated badge, keyed workspace tabs, IndexedDB offline draft queue, persistent `client_draft_id` across `502`/`504`/reload/`401` expiry, per-item progress flush, cross-tab sync lock, photo consent + 14-day retention, explicit storage error surfacing | **PARTIAL** | Headless 360px Playwright suite (`8/8`) passes (incl. `401` session-expiry recovery); **physical low-end Android flaky-3G walkthrough** (`OFF-01`, `OPS-02`) remains open |
| **Gate D** — Domain & Language | Sample-data lock (`validated: false`), numeric yield/profit withheld when unvalidated, CSV/PDF sample watermarks, strict `AgronomyRulesSchema` metadata/expiry/unit checks, `sanitizePhotoCues`, `i18n:audit` (0 critical English leakage) | **BLOCKED (Human Review Pending)** | Engineering schema & safety locks verified; native Amharic/Afaan Oromo screen/audio review (`LANG-01`), consent comprehension, legal approval (`DATA_PROTECTION_CHECKLIST.md`), and MoA/EIAR agronomic decision (`AGR-01`) remain open |
| **Gate E** — Operations & Providers | Local `.env.example`, `deploy/` single-writer host templates (`systemd`, `Caddyfile`, off-host backup sync, `validate-deploy.sh`), `RUNBOOK.md`, AES-256-GCM backup + restore drill | **BLOCKED** | Blocked until host target, encrypted volume, domain TLS, off-host bucket, named owners (`RUNBOOK.md`), confirmed pilot kebeles/dates (`pilot-plan.md`), host `ffmpeg`, live `PROV-01`, and physical DA rehearsal are supplied/executed |

---

## 2. Ticket Evidence Log

| Issue ID | Commit / Scope | Owner | Key Files Changed | Verification Evidence | Result | Reviewer |
|---|---|---|---|---|---|---|
| **DB-01** | `7ca4f02` + Phase 1 | Engineering | `backend/src/types.ts`, `repository.ts`, `sqlite-repo.ts`, `router.ts`, `frontend/src/lib/types.ts`, `plots/new/page.tsx`, `p0-remediation.test.ts`, `phases-flow.spec.ts` | `organizations.test.ts` + `p0-remediation.test.ts` (atomic SQLite transactions, rollback, concurrency dedup, consent metadata) + Playwright cross-org denial E2E (`403`/`404` across UI, plot API, org dashboard, `report.csv`); legal consent sign-off still pending | **PARTIAL** | Pending |
| **SEC-01** | `7ca4f02` | Engineering | `backend/src/channels/index.ts`, `router.ts`, `server.ts`, `.env*.example` | `channels.test.ts`: `403` bad secret, `update_id` replay deduplication, `503` unconfigured prod; live signed SMS/IVR contract unimplemented (kept disabled/mock) | **PARTIAL** | Pending |
| **OPS-01** | `7ca4f02` + Phase 1 | Engineering | `sqlite-repo.ts`, `model-registry.ts`, `usage-caps.ts`, `docs/RUNBOOK.md` | `sqlite-db.test.ts` + E2E encrypted backup/restore server reopen (`ops02-backup-restore.test.ts`, `phases-flow.spec.ts`); remote persistent host volume & live restore drill on target host still pending | **PARTIAL** | Pending |
| **QA-01 / QA-02** | `dce743b` | Engineering | `backend/tests/unit/p0-remediation.test.ts`, `rules-engine.test.ts`, `frontend/scripts/run-e2e.mjs`, `frontend/playwright.config.ts`, `tests/e2e/*`, `ci.yml` | GitHub Actions CI Run ([`#51833683664`](https://github.com/metiinie/Soily-Ai/actions/runs/51833683664)) **PASS** on `dce743b`: backend build & Vitest (`18` files, `63` tests), `deploy/validate-deploy.sh`, secret scan, clean-checkout backup/restore & load/smoke tests, `npm run lint`, `npx tsc --noEmit`, `npm run build`, and Playwright (**8/8** passing on 360px Chromium covering cross-org denial, `504`/`401` retry, per-item flush, cross-tab lock, quota error, backup/restore reopen) | **PASS** | Pending |
| **MOB-01 / OFF-01** | `1eb4449` + Phase 1 | Engineering | `frontend/src/lib/offline-sync.ts`, `AppContext.tsx`, `OfflineSyncPill.tsx`, `plots/new/page.tsx`, `HarvestModal.tsx`, `ArtifactPlanTab.tsx`, `PlotWorkspace.tsx` | IndexedDB draft storage (`soily_offline_db_v1`) w/ explicit quota/open error banner, `local_photo_consent` + 14-day retention + 1.5 MB limit, persistent `client_draft_id` across `504`/reload/`401` session expiry (w/ auto-sync on re-login), per-item IndexedDB flush, Web Lock + lease cross-tab guard; **physical low-end Android flaky-3G test still pending** | **PARTIAL** | Pending |
| **AGR-01** | `7ca4f02` + Phase 1 | Engineering | `backend/src/agronomy/rules-engine.ts`, `router.ts`, `season-report.ts`, `production-record.ts`, `ArtifactPlanTab.tsx`, `PlotWorkspace.tsx`, `rules-engine.test.ts`, `p0-remediation.test.ts` | Numeric `yield_estimate`/`profit_estimate`/`prediction` withheld server-side and UI when `validated: false`; sample watermarks in Plan/Ask Soilly/CSV/PDF; `AgronomyRulesSchema` enforces `geography`, `seasons`, `approved_by`, `approval_date`, non-expired `expires_at`, unit (`kg/ha`), and zero placeholders when `validated: true`; external **MoA/EIAR Path A/B sign-off** still pending | **PARTIAL** | Pending |
| **PROV-01** | `e6ee9ee` | Engineering | `backend/src/monitoring/telemetry.ts`, `backend/tests/unit/providers.test.ts`, `backend/scripts/prov01-smoke.mjs` | Unit tests (`401`/`503`/prompt injection/circuit-breaker) & `npm run prov01:smoke` mock suite pass; host `ffmpeg` (`installed: false`), live credentials, and field audio scoring pending | **BLOCKED (Live Creds & Host `ffmpeg` Pending)** | Pending |
| **LANG-01** | `e6ee9ee` + Phase 1 | Native Reviewers & Legal | `export-native-review-csv.mjs`, `check-i18n-leakage.mjs`, `translations-needs-native-review.csv`, `TopBar.tsx`, `am.json`, `om.json`, `privacy/page.tsx` | `npm run i18n:audit` reports 334/334 keys translated with 0 critical English leakage and review badge rendered; human native screen/audio review, dialect confirmation, comprehension testing, and legal approval pending | **BLOCKED (Human/Legal Review Pending)** | Pending |
| **OPS-02** | `1eb4449` + Phase 1 | Engineering / Ops | `.env.example`, `deploy/*`, `backend/scripts/backup-lib.mjs`, `backup-db.mjs`, `restore-db.mjs`, `router.ts`, `.github/workflows/ci.yml`, `docs/RUNBOOK.md`, `docs/pilot-plan.md`, `docs/field-test-script.md` | Encrypted backup/restore + `deploy/validate-deploy.sh` pass locally; remote host provisioning, persistent encrypted volume, TLS, off-host target, named owners, pilot kebeles/dates, and physical DA rehearsal blocked | **BLOCKED (Host & Partner Details Pending)** | Pending |

---

## 3. Sign-Off Block (Required Before Pilot Launch)

- **Engineering Owner:** ________________________ Date: ____________ Result: `[ ] GO  [ ] NO-GO`
- **Product Owner:** ____________________________ Date: ____________ Result: `[ ] GO  [ ] NO-GO`
- **Agronomy Reviewer:** ________________________ Date: ____________ Result: `[ ] GO  [ ] NO-GO`
- **Data Protection / Legal:** __________________ Date: ____________ Result: `[ ] GO  [ ] NO-GO`
