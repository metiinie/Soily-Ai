# Soilly — Pilot Release Evidence & Gate Sign-Off

**Roadmap:** [`docs/PILOT_READINESS_PLAN.md`](PILOT_READINESS_PLAN.md)  
**Target Release:** Supervised usability pilot (local SQLite `soily.db`, `validated: false` sample lock)

---

## 1. Gate Status Overview

| Gate | Scope | Current Status | Blocking / Next Action |
|---|---|---|---|
| **Gate A** — Architecture & Security | SQLite active, org/consent boundaries, webhook fail-closed & replay protection, persistent operational state, AES-256-GCM backup/restore | **Ready (Engineering Verified)** | Confirm persistent volume, TLS, and OS permissions (`0700`/`0600`) on target pilot host (`OPS-02`) |
| **Gate B** — Quality & CI | Backend unit suite, frontend lint/typecheck/build, secret scan, i18n audit, port-isolated headless Chromium E2E | **PASS (CI Verified)** | GitHub Actions Run #14 (`https://github.com/metiinie/Soily-Ai/actions/runs/51666587121`) passed on commit `1eb4449` |
| **Gate C** — Mobile & Offline | `360px` demo/not-validated badge, keyed workspace tabs, polygon centroid + manual Lat/Lon, idempotent offline drafts, resilient sync & `z-[60]` modals | **Engineering Verified — Physical Android pending** | Run physical low-end Android 3G/offline test & DA walkthrough (`OFF-01`, `OPS-02`) |
| **Gate D** — Domain & Language | Sample-data lock (`validated: false`), `sanitizePhotoCues`, `i18n:audit` (zero critical English leakage) | **Engineering Locked — Human Review Pending** | Native review of 334 strings (`LANG-01`), consent script translation, legal sign-off (`DATA_PROTECTION_CHECKLIST.md`), MoA/EIAR decision (`AGR-01`) |
| **Gate E** — Operations & Providers | Local `.env.example`, `deploy/` single-writer host templates (`systemd`, `Caddyfile`, off-host backup sync, `validate-deploy.sh`), `RUNBOOK.md`, AES-256-GCM backup + restore drill | **Templates Ready — Production & Field BLOCKED** | Blocked until host target, encrypted volume, domain TLS, off-host bucket, named owners (`RUNBOOK.md`), confirmed pilot kebeles/dates (`pilot-plan.md`), `ffmpeg`, live `PROV-01`, and physical DA rehearsal are supplied/executed |

---

## 2. Ticket Evidence Log

| Issue ID | Commit SHA | Owner | Key Files Changed | Verification Evidence | Result | Reviewer |
|---|---|---|---|---|---|---|
| **SQLite Migration** | `4a0f600` | Engineering | `backend/src/data/sqlite-repo.ts`, `session.ts`, `backup-db.mjs`, `restore-db.mjs` | `16` test files (`48` tests), `VACUUM INTO` + `PRAGMA integrity_check` restore drill | **PASS** | Pending |
| **DB-01** | `7ca4f02` | Engineering | `backend/src/router.ts`, `sqlite-repo.ts`, `frontend/src/app/plots/new/page.tsx`, `backend/scripts/audit-org-plots.mjs` | `organizations.test.ts` (3/3), `audit-org-plots.mjs` (`null_org_plots: 0`) | **PASS** | Pending |
| **SEC-01** | `7ca4f02` | Engineering | `backend/src/channels/index.ts`, `router.ts`, `server.ts`, `.env*.example` | `channels.test.ts` (4/4): `403` bad secret, `update_id` replay deduplication, `503` unconfigured prod | **PASS** | Pending |
| **OPS-01** | `7ca4f02` | Engineering | `sqlite-repo.ts`, `model-registry.ts`, `usage-caps.ts`, `docs/RUNBOOK.md` | `sqlite-db.test.ts` (3/3): restart persistence of model mode & quotas, backup/restore | **PASS** | Pending |
| **QA-01 / QA-02** | `1eb4449` + working tree | Engineering | `frontend/src/app/api/[...path]/route.ts`, `run-e2e.mjs`, `ci.yml`, `tests/e2e/*` | `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm run test:e2e` (**3/3 passing** incl. partial-fail retry, reload persistence, DA org consent & `/privacy` withdrawal) | **PASS** | Pending |
| **MOB-01 / OFF-01** | `1eb4449` + working tree | Engineering | `Sidebar.tsx`, `WorkspaceShell.tsx`, `OfflineSyncPill.tsx`, `offline-sync.ts`, `plots/new/page.tsx`, `modals/*` | Partial photo upload resume, 550K photo quota guard, `360px` draft status/retry popover, `sqlite-db.test.ts`, Playwright E2E (**PASS** headless; physical Android pending) | **PASS (physical Android pending)** | Pending |
| **AGR-01** | `7ca4f02` | Engineering | `rules-engine.ts`, `calendar-engine.ts`, `watch-engine.ts`, `llm/types.ts` | `rules-engine.test.ts` (5/5), `snapshot.test.ts` (3/3) | **PASS** | Pending |
| **PROV-01** | `e6ee9ee` | Engineering | `backend/src/monitoring/telemetry.ts`, `backend/tests/unit/providers.test.ts`, `backend/scripts/prov01-smoke.mjs` | Unit tests (`401`/`503`/prompt injection/circuit-breaker) & `npm run prov01:smoke` mock suite **PASS**; `ffmpeg` (`installed: false`) & live credentials/audio samples pending | **IN PROGRESS** | Pending |
| **LANG-01** | `e6ee9ee` + working tree | Native Reviewers & Legal | `export-native-review-csv.mjs`, `check-i18n-leakage.mjs`, `translations-needs-native-review.csv`, `TopBar.tsx`, `am.json`, `om.json`, `privacy/page.tsx` | Prioritized CSV w/ tracking columns, stripped English tag from `demoBanner`, mobile review badge, `npm run i18n:audit` (0 leakage); human native/legal review pending | **IN PROGRESS** | Pending |
| **OPS-02** | `1eb4449` + working tree | Engineering / Ops | `.env.example`, `deploy/*`, `backend/scripts/backup-lib.mjs`, `backup-db.mjs`, `restore-db.mjs`, `router.ts`, `.github/workflows/ci.yml`, `docs/RUNBOOK.md`, `docs/pilot-plan.md`, `docs/field-test-script.md` | Encrypted backup/restore + clean-checkout CI ([#51666587121](https://github.com/metiinie/Soily-Ai/actions/runs/51666587121)) + `deploy/validate-deploy.sh` **PASS** locally; remote host provisioning & field launch **BLOCKED** pending owners, domain, volume, off-host target & pilot details | **IN PROGRESS (Templates Verified; Launch Blocked)** | Pending |

---

## 3. Sign-Off Block (Required Before Pilot Launch)

- **Engineering Owner:** ________________________ Date: ____________ Result: `[ ] GO  [ ] NO-GO`
- **Product Owner:** ____________________________ Date: ____________ Result: `[ ] GO  [ ] NO-GO`
- **Agronomy Reviewer:** ________________________ Date: ____________ Result: `[ ] GO  [ ] NO-GO`
- **Data Protection / Legal:** __________________ Date: ____________ Result: `[ ] GO  [ ] NO-GO`
