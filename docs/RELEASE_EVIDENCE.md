# Soilly — Pilot Release Evidence & Gate Sign-Off

**Roadmap:** [`docs/PILOT_READINESS_PLAN.md`](PILOT_READINESS_PLAN.md)  
**Target Release:** Supervised usability pilot (local SQLite `soily.db`, `validated: false` sample lock)

---

## 1. Gate Status Overview

| Gate | Scope | Current Status | Blocking / Next Action |
|---|---|---|---|
| **Gate A** — Architecture & Security | SQLite active, org/consent boundaries, webhook fail-closed & replay protection, persistent operational state, backup/restore | **Ready (Engineering Verified)** | Confirm persistent volume, TLS, and OS permissions (`0700`/`0600`) on target pilot host (`OPS-02`) |
| **Gate B** — Quality & CI | Backend unit suite, frontend lint/typecheck/build, secret scan, smoke/load tests, port-isolated E2E runner | **Partial — Chromium E2E pending online/host browser** | Run `npx playwright install chromium && npm run test:e2e` on CI / host with browser binary |
| **Gate C** — Mobile & Offline | `360px` demo/not-validated badge, keyed workspace tabs, polygon centroid + manual Lat/Lon, idempotent offline drafts, offline mic disable | **Engineering Verified — Physical Android pending** | Run physical low-end Android 3G/offline test & DA walkthrough (`OFF-01`, `OPS-02`) |
| **Gate D** — Domain & Language | Sample-data lock (`validated: false`), `sanitizePhotoCues`, `i18n:audit` (zero critical English leakage) | **Engineering Locked — Human Review Pending** | Native review of 334 strings (`LANG-01`), consent script translation, legal sign-off (`DATA_PROTECTION_CHECKLIST.md`), MoA/EIAR decision (`AGR-01`) |
| **Gate E** — Operations & Providers | Local `.env` / `.env.local` templates, `RUNBOOK.md`, backup/restore rehearsal | **Local Ready — Staging/Field Pending** | Confirm pilot kebeles/crops/dates, install `ffmpeg` on host, execute `PROV-01` live checks & `OPS-02` host cron |

---

## 2. Ticket Evidence Log

| Issue ID | Commit SHA | Owner | Key Files Changed | Verification Evidence | Result | Reviewer |
|---|---|---|---|---|---|---|
| **SQLite Migration** | `4a0f600` | Engineering | `backend/src/data/sqlite-repo.ts`, `session.ts`, `backup-db.mjs`, `restore-db.mjs` | `16` test files (`48` tests), `VACUUM INTO` + `PRAGMA integrity_check` restore drill | **PASS** | Pending |
| **DB-01** | `7ca4f02` | Engineering | `backend/src/router.ts`, `sqlite-repo.ts`, `frontend/src/app/plots/new/page.tsx`, `backend/scripts/audit-org-plots.mjs` | `organizations.test.ts` (3/3), `audit-org-plots.mjs` (`null_org_plots: 0`) | **PASS** | Pending |
| **SEC-01** | `7ca4f02` | Engineering | `backend/src/channels/index.ts`, `router.ts`, `server.ts`, `.env*.example` | `channels.test.ts` (4/4): `403` bad secret, `update_id` replay deduplication, `503` unconfigured prod | **PASS** | Pending |
| **OPS-01** | `7ca4f02` | Engineering | `sqlite-repo.ts`, `model-registry.ts`, `usage-caps.ts`, `docs/RUNBOOK.md` | `sqlite-db.test.ts` (3/3): restart persistence of model mode & quotas, backup/restore | **PASS** | Pending |
| **QA-01 / QA-02** | `7ca4f02` | Engineering | `frontend/scripts/lint.mjs`, `run-e2e.mjs`, `.github/workflows/ci.yml`, `tests/e2e/*` | `npm run lint`, `tsc`, `next build`, `run-e2e.mjs --list` (ephemeral ports, 3 mobile specs) | **PASS (headless browser run pending)** | Pending |
| **MOB-01 / OFF-01** | `7ca4f02` | Engineering | `TopBar.tsx`, `PlotWorkspace.tsx`, `ArtifactSoilTab.tsx`, `PlotMap.tsx`, `offline-sync.ts`, `VoiceOrTextInput.tsx` | `sqlite-db.test.ts` (`client_draft_id` idempotency), `phases-flow.spec.ts` offline spec | **PASS (physical Android pending)** | Pending |
| **AGR-01** | `7ca4f02` | Engineering | `rules-engine.ts`, `calendar-engine.ts`, `watch-engine.ts`, `llm/types.ts` | `rules-engine.test.ts` (5/5), `snapshot.test.ts` (3/3) | **PASS** | Pending |
| **PROV-01** | Pending commit | Engineering | `backend/tests/unit/providers.test.ts` | Automated failure/401/timeout/injection tests passing; live `iSDAsoil` / `Addis AI` & `ffmpeg` host check pending credentials | **IN PROGRESS** | Pending |
| **LANG-01** | Pending commit | Native Reviewers & Legal | `frontend/scripts/check-i18n-leakage.mjs`, `am.json`, `om.json`, `docs/farmer-consent.md` | `npm run i18n:audit` (0 critical leakage); 334 CSV strings & read-aloud comprehension pending native review | **IN PROGRESS** | Pending |
| **OPS-02** | Pending | Ops / Pilot Lead | `docs/RUNBOOK.md`, `docs/pilot-plan.md`, `docs/field-test-script.md` | Local backup/restore verified; host cron, TLS, confirmed kebeles, and DA walkthrough pending | **PENDING** | Pending |

---

## 3. Sign-Off Block (Required Before Pilot Launch)

- **Engineering Owner:** ________________________ Date: ____________ Result: `[ ] GO  [ ] NO-GO`
- **Product Owner:** ____________________________ Date: ____________ Result: `[ ] GO  [ ] NO-GO`
- **Agronomy Reviewer:** ________________________ Date: ____________ Result: `[ ] GO  [ ] NO-GO`
- **Data Protection / Legal:** __________________ Date: ____________ Result: `[ ] GO  [ ] NO-GO`
