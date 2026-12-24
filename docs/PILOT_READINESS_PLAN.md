# Soilly — Pilot Readiness Roadmap

Status: Proposed implementation plan  
Release: Supervised usability pilot  
Last updated: December 2026

## 1. Objective and pilot boundary

Deliver a reliable plot-first workflow: register a plot with explicit consent, inspect indicative soil information, review clearly labelled sample season guidance, ask for an explanation, and record harvest information. The system remembers the plot but does not learn new agronomic rules automatically.

Planning assumptions (not approved pilot facts): Meher season, 10–20 plots, 2–3 development agents, tef and wheat, Amharic and Afaan Oromo. The agent proposes Amhara and Oromia; the earlier plan proposed Dire Dawa. Confirm the actual kebeles, crops, languages, dates and partners before recruiting. Ada'a, Lume, Bako and Debre Berhan are proposed provider test sites, not confirmed pilot sites.

This release is for usability and record-keeping only unless an authorized agronomic reviewer approves the exact rule package, geography and crops. Sample recommendations must not be presented as actionable advice. Where withholding the numeric plan is possible, prefer that to displaying a potentially misleading sample prescription.

## 2. Architecture decision: SQLite, not Supabase

The newer agent audit reports that Supabase was removed and the active repository is `backend/src/data/sqlite-repo.ts`, using `node:sqlite`, `soily.db` and private media under `SOILY_DATA_DIR`. The earlier roadmap's Supabase RLS remediation is therefore superseded if that audit matches the release branch. Do not restore Supabase or build parallel repositories for this pilot.

Precondition: verify the active branch and runtime before implementation:
- `git status --short`, `git rev-parse --short HEAD`
- `rg -n 'supabase|sqlite-repo|SOILY_DATA_DIR|createPlot|addOrgMemberByEmail' backend frontend`
- `cd backend && npm test && npm run build`
- record migration/schema version, actual deployment topology and test results.

SQLite removes RLS, not authorization, tenant isolation, encryption, consent enforcement or operational risks. Pilot deployment must use a supported persistent volume, a single writable application instance, and a documented backup and recovery process. Do not run horizontally scaled instances against separate local databases. Verify host Node version supports the project's `node:sqlite` usage and the hosting platform preserves the data directory across redeploys.

## 3. Priority P0 — Security, persistence and organization boundaries

### DB-01: Organization membership and plot ownership

Files: `backend/src/data/sqlite-repo.ts`, `backend/src/router.ts`, `frontend/src/app/plots/new/page.tsx`, `backend/tests/unit/organizations.test.ts` (confirm existing test paths).

- Retain the audited `findLocalUserByEmail` implementation; normalize email consistently and enforce uniqueness. Admin-only invite, idempotent duplicate membership, 404 unknown user, 403 unauthorized caller.
- Verify existing and new farmer plot creation inherit the farmer's organization. Never accept a client-supplied organization ID without membership validation.
- Optional DA organization selection must use only authorized organizations. Consent defaults unchecked; record purpose, timestamp, actor, consent version and withdrawal state using the existing consent model where possible. If organization consent is not given, do not silently link the plot for partner access.
- Audit all read/update/list routes for organization boundaries, including farmer, plot, harvest, media and partner exports. SQLite queries must enforce authorization at repository or service boundary, not only hide UI controls.
- Migration/backfill: inspect existing plots with null organization IDs; do not infer consent from farmer ownership. Produce a dry-run report and manually resolve ambiguous records.

Acceptance: authenticated users cannot access another organization's records by ID or list endpoint; organization member invitation and plot linkage behave consistently; no consent implies no partner sharing. Tests cover two organizations, two roles, duplicate invitation, unknown email, direct ID access, plot creation, consent withdrawal and restart.

### SEC-01: Webhook authentication and replay protection

Files: `backend/src/router.ts`, `backend/.env.example`, `backend/.env.production.example`, `backend/tests/unit/channels.test.ts`, relevant channel adapters.

- Preserve Telegram's existing verification. For SMS/IVR, implement the actual provider's signed request protocol when documented. If no provider contract exists, keep those channels disabled/mock-only; do not invent a live authentication contract.
- If a shared-secret integration is later enabled, fail closed in production when missing, compare secrets safely, require TLS, rotate secrets, deduplicate provider event IDs and avoid logging phone numbers, secrets or payloads. Restrict request size and enforce rate limits.
- Verify that webhook processing uses an explicit system identity with narrowly scoped operations. Removing RLS must not grant anonymous callers database access.

Acceptance: missing/incorrect credentials rejected, valid request accepted once, duplicate event handled idempotently, production refuses to enable an unconfigured live channel. Tests for Telegram, disabled SMS/IVR and enabled provider adapter only when available.

### OPS-01: Persistent operational state and data durability

Files: `backend/src/data/sqlite-repo.ts`, `backend/src/learning/model-registry.ts`, `backend/src/limits/usage-caps.ts`, `backend/src/limits/rate-limiter.ts`, `backend/src/telemetry.ts`, `backend/tests/unit/sqlite-db.test.ts`, `docs/RUNBOOK.md`.

- Persist model switch mode and daily usage counters transactionally. Define timezone/day rollover, counter key, concurrent updates and behavior when the DB is unavailable. Separate quota enforcement from rate limiting: use persistent counters for quotas; document bounded in-memory rate limiting or implement durable enforcement if restart bypass is unacceptable.
- Inventory all in-memory state before adding tables. Do not store raw farmer text/audio in generic state or telemetry. Persist only necessary counters/flags; define retention and access.
- Confirm foreign keys, unique constraints, WAL/locking behavior and backup consistency. Verify private media backup and restoration alongside DB references. Document encryption at rest, least-privilege filesystem access, retention, deletion and restore to a separate location.

Acceptance: model mode and counters survive restart, concurrent increments do not lose updates, quota cannot be reset by restart, backups restore DB and referenced media, and pilot host restart preserves data. Define recovery point/time objectives with the operator; no claim of zero data loss without tested storage guarantees.

## 4. Priority P0 — CI and end-to-end release gate

### QA-01: Reproducible lint, test and E2E pipeline

Files: `frontend/package.json`, lockfile, `frontend/eslint.config.mjs` (or actual config), `frontend/scripts/run-e2e.mjs`, `frontend/playwright.config.ts`, `frontend/next.config.ts`, `.github/workflows/ci.yml`.

- Pin compatible ESLint and Next configuration; run existing lint script. Use isolated temporary database/media directories and deterministic seed data.
- Parameterize backend/frontend URLs and ports; allocate ports safely or use CI service ports. Runner must not kill unrelated local processes. Add health checks and bounded startup timeouts.
- CI: clean install, secret scan, backend build/tests, frontend lint/typecheck/build, Chromium E2E, upload reports on failure. Include backup/restore test in isolated environment. Do not run live paid providers in normal PRs.
- Resolve and commit `backend/tests/unit/phase0-hooks.test.ts` changes after checking actual diff and intended test behavior.

Acceptance: clean checkout passes locally and in CI without stopping existing dev servers. Required checks block merge. Capture commit SHA and CI run URL in release evidence.

### QA-02: Pilot critical-path regression suite

Files: `frontend/tests/e2e/happy-path.spec.ts`, `frontend/tests/e2e/phases-flow.spec.ts`, `frontend/src/lib/offline-sync.ts`, backend organization/channel/snapshot/rules tests.

Required scenarios:
1. DA login and farmer registration with explicit consent.
2. Organization selection, no-consent path and cross-org denial.
3. Create plot with GPS and typed history; view saved plot after restart.
4. Indicative soil snapshot with missing provider data and confidence label.
5. Sample guidance visible on mobile; cannot be mistaken for validated advice.
6. Ask Why returns grounded explanation or safe fallback; no invented nutrient values.
7. Offline draft, reconnect, sync once, reload and confirm persistence.
8. Retry after partial failure without duplicate plot/harvest.
9. Record harvest and verify rules/model baseline remain unchanged.
10. Unauthorized and replayed webhooks rejected.
11. Restore backup and reopen existing plot.
12. Consent withdrawal blocks further sharing and follows documented deletion policy.

## 5. Priority P0 — Mobile and offline reliability

### MOB-01: Mobile safety and workspace correctness

Files: `frontend/src/components/workspace/TopBar.tsx`, `frontend/src/components/workspace/PlotWorkspace.tsx`, `frontend/src/components/artifacts/ArtifactSoilTab.tsx`, `frontend/src/components/artifacts/ArtifactWatchTab.tsx`, `frontend/src/components/PlotMap.tsx`, `frontend/src/lib/geo.ts`.

- Show a compact, persistent, localized demo/not-validated indicator at 360×800 and 390×844, with full accessible text. Also label individual sample cards, exports and explanations. Avoid relying solely on color or top navigation.
- Derive soil display values from current snapshot props or use a keyed component with explicit edit-reset behavior. Do not overwrite unsaved DA edits when background data refreshes.
- Fit polygon bounds/centroid for existing geometry, preserve user-entered GPS and permit manual coordinate entry. Do not depend on online map tiles for coordinate capture.
- Verify touch target size, keyboard navigation, font scaling, no horizontal overflow and accessible confidence labels.

Acceptance: Playwright mobile tests and physical Android walkthrough show current plot data, visible warning and usable map fallback. Switching plots cannot display stale soil values.

### OFF-01: Offline draft lifecycle and voice fallback

Files: `frontend/src/components/ui/VoiceOrTextInput.tsx`, `frontend/src/lib/offline-sync.ts`, `frontend/public/sw.js`, registration and harvest forms.

- Inventory IndexedDB/Dexie queues, draft schema, media references, service-worker cache and sync retry logic. Define draft states: local, pending, syncing, failed, synced; show timestamps and actionable retry.
- Store compressed photo locally only with explicit user consent; define maximum size and retention. Use client-generated idempotency keys for plot and harvest submissions. Handle partial uploads and preserve drafts on authentication expiry.
- Offline voice: either record locally with a clear pending indicator and consent, or disable remote transcription and offer typed input. Never silently discard recordings or promise offline transcription when unavailable.
- Test offline registration and harvest separately, including browser restart, flaky 3G, expired session, duplicate sync and server restart. Document which soil/plan/voice functions require connectivity.

Acceptance: draft survives reload, reconnect syncs exactly once, failed items remain recoverable, no stale demo data is mistaken for a live response. Physical low-end Android test required; emulation alone is insufficient.

## 6. Priority P0 — Agricultural safety and language review

### AGR-01: Sample-data lock and rule package validation

Files: `backend/data/agronomy_rules.json`, `backend/data/crop_calendar.json`, `backend/data/alert_rules.json`, `backend/tests/unit/phase1-pilot.test.ts`, `backend/tests/unit/rules-engine.test.ts`, `backend/tests/unit/snapshot.test.ts`, `docs/moa-eiar-email.md`, `docs/pilot-plan.md`.

- Keep `validated:false` for all sample packages. Enforce server-side validation: reject placeholders, malformed ranges, missing source/version/geography/crop/season metadata and inconsistent units. Do not trust a frontend flag.
- Path A: reviewer-approved package for exact pilot geography, crop and season; record reviewer, source, version, approval date, expiry and rollback. Enable only that package.
- Path B: usability-only pilot. Suppress actionable prescriptions where feasible; show explicit sample label in all surfaces and train DAs not to recommend actions based on sample outputs.
- Preserve `sanitizePhotoCues`: no photo-derived nutrient values or chemistry. Soil properties require source, depth, units, uncertainty and fallback labels. No fabricated yield/profit estimates. Harvest observations never auto-update rules.
- Keep Watch disabled or sample-only; weather/satellite `no_data` must be explicit. No new pipelines.

Acceptance: tests reject false validation, placeholders, invalid units/ranges and unsupported geography; photo output cannot leak nutrient numbers into cards or explanations; sample guidance cannot become actionable through exports, API or language translation.

### LANG-01: Native review and consent comprehension

Files: `docs/translations-needs-native-review.csv`, `frontend/src/i18n/am.json`, `frontend/src/i18n/om.json`, `docs/farmer-consent.md`, `docs/DATA_PROTECTION_CHECKLIST.md`, `docs/field-test-script.md`.

- Prioritize login, consent, registration, snapshot, plan, explain, harvest, privacy and withdrawal. Track reviewer, date, version, unresolved terms and second-reviewer approval for high-risk consent/safety wording.
- Native Amharic and Afaan Oromo reviewers must review actual rendered screens and audio, not just 334 strings. Confirm dialect suitability with pilot community. Do not mark a locale globally verified until all required strings and flows are reviewed.
- Consent script: purpose, voluntary participation, data collected, photos/audio, access/sharing, retention, withdrawal, support contact and consequences. Obtain legal/data protection review and partner approval. Record consent version and withdrawal contact.

Acceptance: all critical strings approved; fallback strings are visible to QA; no English leakage in consent/safety flows; comprehension tested with at least two native speakers per language if available, with unresolved issues blocking enrollment.

## 7. Priority P1 — Provider and staging verification

### PROV-01: Live provider smoke and field scoring

Files: `backend/src/providers/soil/isdasoil.ts`, `backend/src/providers/soil/soilgrids.ts`, `backend/src/providers/speech/addis.ts`, `backend/src/providers/speech/audio-convert.ts`, `backend/src/providers/llm/index.ts`, `docs/field-test-script.md`, backend environment examples.

- Verify host `ffmpeg` and mobile audio formats. Use representative, consented recordings and coordinates from the actual pilot geography after confirmation. Record provider version, language, latency, error rate, fallback and cost. Do not put credentials in docs or CI.
- Soil provider tests: correct units/depth and provenance; simulate timeout, 401, 500 and missing data. Do not assume fallback data is agronomically equivalent.
- STT: evaluate 24–30 recordings only if recruitment and consent allow; use a documented rubric, independent scoring and per-language results. The agent's proposed ≥2.3/3 is a draft threshold, not a scientifically established acceptance criterion; agree threshold before scoring.
- LLM: test grounded answers, prompt injection from farmer text, unsupported language, provider timeout and safe fallback. No invented fertilizer amounts or chemistry. Disable provider on repeated failures.

Acceptance: provider evidence stored without raw personal data; fallback tested; budget and quotas agreed; failures degrade safely. Live provider success is required only for features enabled in the pilot.

## 8. Priority P1 — Operations, rehearsal and release

### OPS-02: Pilot runbook and restore drill

Files: `backend/scripts/backup-db.mjs`, `backend/scripts/restore-db.mjs`, `docs/RUNBOOK.md`, `docs/pilot-plan.md`, `docs/field-test-script.md`.

- Configure daily encrypted backups and private media handling on persistent storage; test restore to isolated host. Document monitor, owner, escalation, disk capacity, TLS, secret rotation, deploy/rollback, incident reporting and data breach response.
- Verify actual `npm run backup`/`restore` commands and restore behavior from a clean checkout. Define retention and test evidence. Health check must not expose sensitive details.
- Train DAs on consent, sample-data limitation, offline recovery and escalation. Conduct a timed walkthrough on actual device; 10 minutes is a rehearsal target, not a release guarantee. Require every participating DA to pass, not just two of three.

### Pilot release gates

Gate A — Architecture/security: active SQLite confirmed, persistent volume, authorization/consent tests, webhook fail-closed behavior, backup/restore.

Gate B — Quality: clean CI, all critical E2E scenarios, no P0/P1 defects, release commit recorded.

Gate C — Mobile/offline: physical Android test, draft recovery, sync idempotency, safety labels visible.

Gate D — Domain/language: sample lock or authorized rule package; native critical-flow review, consent and legal approval.

Gate E — Operations: named owners, pilot location confirmed, provider evidence, training, incident plan, rollback and support contacts.

GO only when all applicable gates are signed by engineering, product, agronomy and data protection owners. Otherwise NO-GO; disable unsafe features or remain in staging.

## 9. Delivery order and dependencies

| Order | Work | Depends on |
|---|---|---|
| 0 | Verify active branch, topology and schema | None |
| 1 | DB-01, SEC-01, OPS-01 | Baseline |
| 2 | QA-01 CI and isolated runner | Baseline |
| 3 | MOB-01 and OFF-01 | Baseline; QA harness |
| 4 | AGR-01 and LANG-01 | Partner/reviewer input; can start in parallel |
| 5 | QA-02 complete E2E | DB/security/mobile/offline work |
| 6 | PROV-01 and OPS-02 | Staging, credentials, consent, pilot location |
| 7 | Physical rehearsal and gate sign-off | All applicable P0/P1 work |

Week estimates from the agent are planning estimates only. Do not commit to a field date until dependencies, reviewer availability and season dates are confirmed.

## 10. Explicitly deferred

No new crops, live weather/satellite pipelines, background Watch cron, live SMS/IVR without signed agreements, partner APIs without approved contracts, autonomous agronomic learning, or baseline model replacement. Retain the agent's proposed ML gates (two seasons, 30+ plots/crop, 10+ held-out plots and improvement over baseline) as future evaluation criteria, not pilot commitments.

## 11. Evidence and sign-off template

For each ticket record: issue ID, commit SHA, owner, files changed, tests run, screenshots/logs with sensitive data redacted, migration/rollback notes, acceptance result and reviewer. Store CI links and restore evidence in the release record, not secrets or farmer data.

### Decisions and assumptions

- Supabase tasks from the earlier roadmap are superseded only if the SQLite baseline is verified on the release branch.
- Agent-proposed Amhara/Oromia and earlier Dire Dawa scope conflict; no location selected.
- SQLite single-writer deployment and fail-closed webhook behavior are engineering recommendations, not verified host properties.
- Proposed test file names must be confirmed against the active repository.
- No source code was changed or tested while preparing this roadmap; it reconciles the supplied agent audit with the earlier roadmap.
