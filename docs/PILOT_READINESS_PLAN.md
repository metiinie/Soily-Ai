# Soilly Pilot-Readiness Implementation Plan

**Target Pilot:** Ethiopian Meher season field pilot (Amhara & Oromia, `tef` and `wheat`, 10–20 plots, 2–3 Development Agents)  
**Guiding Principle:** *Plot-first. Decision-driven. Explainable. Harvest-informed.*  
**Non-Negotiable Safeguards:**
- Never invent agronomy: keep `"validated": false` and show `"Demo guidance, not validated"` everywhere until MoA/EIAR/HaFAS-validated rules are reviewed and loaded.
- Photos give visual cues only (`sanitizePhotoCues`), never nutrient numbers; soil properties and yield/profit estimates always show confidence levels or ranges.
- Harvest records inform analytics and validated feedback only — agronomic rules are never auto-modified from farmer yields.
- **Scope discipline:** No unnecessary feature expansion (do not add new crops, undocumented partner APIs, or live weather/satellite integrations outside the Meher core-loop pilot).

---

## 1. Current Codebase Baseline (Verified)

- **Database Architecture:** Supabase (`supabase-repo.ts`, `backend/supabase/`, `@supabase/*`) was **removed** in favor of a zero-external-service **local SQLite database** (`node:sqlite` in `backend/src/data/sqlite-repo.ts`, storing `soily.db` + `private-media/` under `SOILY_DATA_DIR`).
- **Automated Checks Passing Today:**
  - `node scripts/secret-scan.mjs` (`0` secrets)
  - `cd backend && npm run build && npm test` (**16/16 test files, 48/48 tests**)
  - `node scripts/smoke-test.mjs` and `cd backend && npm run load-test`
  - `cd backend && npm run backup && npm run restore` (`VACUUM INTO` + `PRAGMA integrity_check`)
  - `cd frontend && npx tsc --noEmit && npm run build` (16 App Router routes)
- **Known Gaps Blocking Field Pilot:**
  1. **Frontend lint & E2E blind spots:** `npm run lint` fails (`eslint` missing); `frontend/scripts/run-e2e.mjs` hardcodes ports `3000`/`4000` (colliding with running servers via `EADDRINUSE`); `.github/workflows/ci.yml` does not run `lint` or Playwright E2E.
  2. **Post-refactor mobile UI & offline edge cases:** `TopBar.tsx` hides the demo banner on `< md` (`360px` mobile); `ArtifactSoilTab.tsx` does not sync state on prop changes; `PlotMap.tsx` centers polygons on Addis Ababa instead of the polygon centroid; offline voice answers in `VoiceOrTextInput.tsx` fail when offline instead of degrading cleanly.
  3. **In-memory operational state & webhook auth:** `usage-caps.ts`, `rate-limiter.ts`, `model-registry.ts`, and `telemetry.ts` reset on server restart; SMS/IVR inbound webhooks have no shared-secret check.
  4. **Domain & Language Gates:** `agronomy_rules.json`, `crop_calendar.json`, and `alert_rules.json` remain `0.1.0-sample` (`validated: false`); `334` strings in `docs/translations-needs-native-review.csv` and `docs/farmer-consent.md` require native review; live `iSDAsoil` / `Addis AI` providers have not yet been field-scored against real Ethiopian audio and coordinates.

---

## 2. Status of the Three Former Supabase Integration Blockers

Because Soilly migrated from Supabase to local SQLite (`backend/src/data/sqlite-repo.ts`), the original Supabase/PostGIS/RLS failure modes are largely eliminated, **but each area has specific remaining hardening and verification tasks**:

| # | Former Supabase Blocker | Current Status in Local SQLite | Remaining Work Required for Pilot |
|---|---|---|---|
| **B1** | **`addOrgMemberByEmail` queried `profiles.ilike("full_name", email)`** (failed in Supabase because `profiles` lacked `email`) | **Resolved in SQLite:** `SqliteDataRepository.addOrgMemberByEmail` (`backend/src/data/sqlite-repo.ts`) queries `users` via `findLocalUserByEmail` (`LOWER(email)`). | Add UI/API regression coverage for `/orgs` member invite (valid invite, duplicate upsert, unknown email `404`, non-admin `403`). |
| **B2** | **`POST /api/plots` omitted `org_id` on `createPlot`** | **Partially resolved:** `router.ts` passes `new_farmer.org_id` to `createPlot`, and `sqlite-repo.ts` inherits `farmer.org_id` when omitted. | Allow DAs in `frontend/src/app/plots/new/page.tsx` to optionally select their organization + record `org_consent` when registering a farmer, and add an org-linkage test. |
| **B3** | **Channel webhooks blocked by RLS `anon` client** | **Eliminated in SQLite:** `POST /api/channels/webhook/:channel` runs directly against `soily.db` without Supabase RLS blocking. | Add shared-secret header verification for `sms`/`ivr` webhooks (matching `TELEGRAM_WEBHOOK_SECRET` in `router.ts`) and verify Telegram/SMS/IVR routes are covered by tests. |

---

## 3. Prioritized Pilot-Readiness Roadmap

### Priority 1 — Persistence, Webhook Security & Org Linkage Hardening (Week 1)

**Goal:** Ensure zero data loss across restarts, complete organization consent/registration wiring, and secure webhook/ops boundaries.

| Task | Exact Files | Acceptance Criteria | Dependencies |
|---|---|---|---|
| **1.1 Persist operational flags & daily spend counters in SQLite** | `backend/src/data/sqlite-repo.ts`, `backend/src/learning/model-registry.ts`, `backend/src/limits/usage-caps.ts` | Create a lightweight `system_state` (key/value) and `daily_usage_counters` table in `sqlite-repo.ts` so `model_switch_mode` (`auto`/`baseline`) and daily `speech`/`llm`/`sms`/`ivr_minutes` caps survive backend restarts. | None |
| **1.2 Org selection & consent during plot registration** | `frontend/src/app/plots/new/page.tsx`, `backend/src/router.ts` | If the signed-in DA belongs to >=1 organization (`/api/orgs`), Step 1 of `/plots/new` offers an optional organization selector + explicit `org_consent` checkbox (default unchecked). | None |
| **1.3 Webhook authentication for SMS/IVR + `createPlot` org test** | `backend/src/router.ts`, `backend/.env.example`, `backend/.env.production.example` | `POST /api/channels/webhook/sms` and `/ivr` reject unauthenticated requests when `CHANNEL_WEBHOOK_SECRET` is configured (HTTP `403`), matching `TELEGRAM_WEBHOOK_SECRET`. | None |
| **1.4 Commit/clean working tree diff** | `backend/tests/unit/phase0-hooks.test.ts` | Verify and commit the pending `phase0-hooks.test.ts` update (`getForecast`/`getVegetationCue` date arg & `no_data` branch) so `main` is clean. | None |

**Regression Tests (Priority 1):**
- Add restart-persistence assertions in `backend/tests/unit/sqlite-db.test.ts`: set `model_switch_mode = "baseline"`, consume speech/LLM quota, call `closeAllSqliteConnectionsForTest()`, reload, and assert both mode and daily quota counts persist.
- Add `POST /api/plots` org-inheritance + `CHANNEL_WEBHOOK_SECRET` `403` tests in `backend/tests/unit/organizations.test.ts` and `backend/tests/unit/channels.test.ts`.

---

### Priority 2 — End-to-End Testing, Lint & CI Gate (Week 1)

**Goal:** Ensure every PR and UI change is verified automatically on a `360px` mobile viewport before DAs touch the app.

| Task | Exact Files | Acceptance Criteria | Dependencies |
|---|---|---|---|
| **2.1 Fix `frontend` ESLint setup** | `frontend/package.json`, `frontend/eslint.config.mjs` (or `.eslintrc.json`) | `cd frontend && npm run lint` runs cleanly with exit code `0` (installing `eslint` + `eslint-config-next`). | None |
| **2.2 Port-isolated E2E runner** | `frontend/scripts/run-e2e.mjs`, `frontend/playwright.config.ts`, `frontend/next.config.ts` | `run-e2e.mjs` picks free/dedicated ports (e.g., `BACKEND_PORT=4100`, `PORT=3100` via `BACKEND_URL=http://127.0.0.1:4100`) so `npm run test:e2e` succeeds even when dev servers are running on `3000`/`4000`. | None |
| **2.3 Wire `lint` + Playwright E2E into CI** | `.github/workflows/ci.yml` | CI installs Chromium (`npx playwright install --with-deps chromium`), runs `npm run lint`, and runs `npm run test:e2e` (`happy-path.spec.ts` + `phases-flow.spec.ts`) on every push/PR. | Tasks 2.1, 2.2 |
| **2.4 Expand E2E coverage for critical pilot regressions** | `frontend/tests/e2e/happy-path.spec.ts`, `frontend/tests/e2e/phases-flow.spec.ts` | Verify mobile (`360px`) visibility of `demo-guidance-banner`, offline registration + harvest draft queueing & auto-sync (`offline-sync.ts`), and `/orgs` dashboard rendering (`admin@soily.demo`). | Task 2.2, Priority 3 |

**Regression Tests (Priority 2):**
- `cd frontend && npm run lint && npx tsc --noEmit && npm run build && npm run test:e2e` must pass end-to-end with zero manual port cleanup.

---

### Priority 3 — Mobile UX, Offline Reliability & Post-Refactor Fixes (Week 1–2)

**Goal:** Guarantee the redesigned workspace (`PlotWorkspace.tsx`) works reliably on `360px` low-end Android phones over intermittent 3G/offline connections.

| Task | Exact Files | Acceptance Criteria | Dependencies |
|---|---|---|---|
| **3.1 Always show `"Demo · not validated"` on mobile (`360px`)** | `frontend/src/components/workspace/TopBar.tsx` | Remove `hidden md:inline-flex` on `data-testid="demo-guidance-banner"` (use a compact mobile pill when `!config.rulesValidated`) so the safety warning is visible on **every** screen at `360px`, not only inside the Plan tab or `/login`. | None |
| **3.2 Sync `ArtifactSoilTab` state with async props** | `frontend/src/components/artifacts/ArtifactSoilTab.tsx`, `frontend/src/components/workspace/PlotWorkspace.tsx` | Add `useEffect` (or `key={plot.id}` + cue sync) so `cueColour`, `cueSurface`, `cueErosion`, `cueConfidence`, and `showAllMetrics` reflect loaded `snapshot` and `isAgent` values without stale initial `useState`. | None |
| **3.3 Center `PlotMap` on polygon centroids** | `frontend/src/components/PlotMap.tsx`, `frontend/src/lib/geo.ts` | When mounting with `geometry.type === "Polygon"`, compute the polygon centroid and render existing polygon vertices/outline instead of centering on `[9.03, 38.74]`. | None |
| **3.4 Offline resilience for voice & map tiles** | `frontend/src/components/ui/VoiceOrTextInput.tsx`, `frontend/src/lib/offline-sync.ts`, `frontend/public/sw.js` | When `!navigator.onLine`, `VoiceOrTextInput` disables remote STT cleanly and shows the typed fallback hint (`dict.register.typeFallback`) instead of attempting failing `/api/media/upload` + `/api/speech/stt` fetches; `PlotMap` allows GPS coordinate entry (`Use my location`) even if OSM tiles fail offline. | None |

**Regression Tests (Priority 3):**
- Playwright E2E test at `360x800` simulating `context.setOffline(true)`: register a plot with compressed photo + typed history answers -> verify `pending-drafts-card` -> `context.setOffline(false)` -> click/auto-trigger sync -> verify plot persists in SQLite and opens Soil/Plan tabs.
- Playwright assertion that `[data-testid="demo-guidance-banner"]` is visible on `/` and `/plots/[id]` at `360px` width whenever `rulesValidated === false`.

---

### Priority 4 — Live Provider Validation & Agronomic Safeguards (Weeks 2–3)

**Goal:** Validate real Ethiopian soil, speech, and LLM providers against staging/pilot conditions while preserving strict agronomic safety boundaries.

| Task | Exact Files | Acceptance Criteria | Dependencies |
|---|---|---|---|
| **4.1 Live Soil Provider check (`iSDAsoil` + `SoilGrids`)** | `backend/src/providers/soil/isdasoil.ts`, `backend/src/providers/soil/soilgrids.ts`, `backend/.env` | Test 5–10 representative coordinates in Ada'a, Lume, Bako, and Debre Berhan with `SOIL_PROVIDER=isdasoil` and `SOIL_FALLBACK=soilgrids`; verify `0-20cm` units, confidence badges, and fallback on simulated `iSDAsoil` `500`/`401`. | Vendor credentials (`ISDA_USERNAME`, `ISDA_PASSWORD`) |
| **4.2 Live Speech & LLM verification (`Addis AI` + `ffmpeg`)** | `backend/src/providers/speech/addis.ts`, `backend/src/providers/speech/audio-convert.ts`, `backend/src/providers/llm/index.ts` | Verify `ffmpeg` is installed on the host so mobile `.webm`/`.mp4` recordings convert to 16 kHz mono WAV; confirm `AddisLlmProvider` responses respect `buildExplainSystemPrompt` (citing confidence levels, never inventing fertilizer numbers or treating photos as lab values). | `ADDIS_API_KEY`, host `ffmpeg` |
| **4.3 Agronomy rules intake or formal Demo-Pilot lock** | `backend/data/agronomy_rules.json`, `docs/moa-eiar-email.md`, `docs/pilot-plan.md` | **Path A (Validated rules obtained):** Replace `tef` & `wheat` entries with HaFAS/EIAR-reviewed packages, keep `"status": "VALIDATED"`, pass `assertValidAgronomyRules()`, set `"validated": true`. **Path B (No official sign-off yet):** Keep `"validated": false` and `"SAMPLE"` strictly locked for the usability/tracking pilot. | MoA / EIAR / HaFAS outreach |
| **4.4 Pilot scope guard on Watch (`weather`/`satellite`)** | `backend/data/crop_calendar.json`, `backend/data/alert_rules.json`, `frontend/src/components/artifacts/ArtifactWatchTab.tsx` | Keep `crop_calendar.json` and `alert_rules.json` at `"validated": false` (do **not** build unvalidated live weather/satellite pipelines for this pilot); verify Watch tab clearly surfaces sample/demo status and `no_data` satellite behavior. | None |

**Regression Tests (Priority 4):**
- `backend/tests/unit/phase1-pilot.test.ts` and `rules-engine.test.ts` continue to reject any rules file where `validated: true` contains `SAMPLE` placeholders or invalid pH ranges.
- `backend/tests/unit/snapshot.test.ts` verifies `sanitizePhotoCues` strips numeric nutrient terms (`pH`, `nitrogen`, `kg/ha`, etc.) from any vision output.
- Manual/logged scoring via `docs/field-test-script.md` Part A & C: `>= 2.3 / 3` average STT accuracy across `am` and `om` (24–30 recordings).

---

### Priority 5 — Native Language Review, Legal Sign-Off & Field Rehearsal (Weeks 2–4)

**Goal:** Remove all machine-translation ambiguity in farmer-facing flows and complete pre-pilot operational readiness.

| Task | Exact Files | Acceptance Criteria | Dependencies |
|---|---|---|---|
| **5.1 Native Amharic & Afaan Oromo review** | `docs/translations-needs-native-review.csv`, `frontend/src/i18n/am.json`, `frontend/src/i18n/om.json` | Native reviewers verify all `334` strings in `translations-needs-native-review.csv` (prioritizing Login, Register, Consent, Snapshot, Plan, Explain, Harvest, Privacy); update `am.json`/`om.json` `_meta.status` once verified and re-run `npm run i18n:export-csv`. | Native `am`/`om` reviewers |
| **5.2 Consent script & pilot metadata completion** | `docs/farmer-consent.md`, `docs/pilot-plan.md`, `docs/DATA_PROTECTION_CHECKLIST.md` | Fill all `[PLACEHOLDER]` fields (cooperative partner, DA/kebele withdrawal phone number, pilot dates); translate the read-aloud & checkbox consent rows in `farmer-consent.md`; obtain legal counsel sign-off on `DATA_PROTECTION_CHECKLIST.md`. | Cooperative focal point & legal review |
| **5.3 Host ops & backup/restore rehearsal** | `backend/scripts/backup-db.mjs`, `backend/scripts/restore-db.mjs`, `docs/RUNBOOK.md` | Configure cron/systemd daily `npm run backup` on the host, set `ERROR_WEBHOOK_URL` + `/health` uptime monitor, and verify a clean `npm run restore` drill before onboarding farmers. | Staging/pilot host |
| **5.4 10-minute DA walkthrough** | `docs/field-test-script.md` | At least 2 of 3 DAs complete registration + Soil Snapshot + Season Plan + Ask Why? in `<= 10 min` on a `360px` Android phone and accurately explain confidence badges and the `"Demo guidance, not validated"` banner. | Priorities 1–4, Task 5.1 |

---

## 4. Explicit Out-of-Scope Guardrails (Do Not Build for Pilot)

To keep the pilot focused and reliable, **defer** the following until after the 10–20 plot Meher pilot review:
- Live Weather (`Open-Meteo`/`CHIRPS`) and Satellite (`Sentinel-2`) ingestion pipelines or daily background Watch cron workers.
- Live SMS / IVR telecom gateway integrations (remain mock-only until signed gateway agreements exist).
- Live partner API integrations (`PARTNER_AGRONOMY_MODE`, `PARTNER_CHANNEL_MODE`) without signed partner API specifications.
- Switching `/learning` off `baseline-crop-avg-v1` (remains strictly gated behind `2+` seasons, `30+` plots/crop, `10+` held-out plots, and lower MAE/RMSE than baseline).
- Additional crops beyond `tef`, `wheat`, `maize`, `sorghum`, or auto-adjusting agronomic rules from pilot harvests.
