# Changelog

All notable changes to Soilly are documented in this file.

## [Phase 7 - Multi-Organization Reliability, Security & Scale] - 2026-12-17
### Added
- **Multi-Organization Isolation Tests (`backend/tests/unit/multi-org-isolation.test.ts`):** Verifies strict isolation between organizations across database records, org dashboards/reports, private media storage, and zero leakage of server-side provider keys.
- **Monitoring, Retries & Cost Budgets (`backend/src/monitoring/telemetry.ts`, `backend/src/jobs/retry-runner.ts`, `backend/src/limits/usage-caps.ts`, `/ops`):** Added structured JSON logging with secret redaction, bounded exponential job/provider retries, graceful provider degradation, avg/p95 latency & failure telemetry, team alert emission, daily/monthly ETB cost budgets, and the `/ops` Operations & Reliability dashboard (`GET /api/ops/status`).
- **Security & CI (`backend/src/security/rate-limiter.ts`, `.github/workflows/ci.yml`, `scripts/secret-scan.mjs`, `scripts/smoke-test.mjs`):** Added sliding-window rate limiting (`429 Retry-After`), HTTP security headers, fatal production guard against default signing secrets, GitHub Actions CI running tests, `npm audit`, secret scan, load test, backup/restore drill, and live server smoke test.
- **Backup/Restore & Load Testing (`backend/scripts/restore-db.mjs`, `backend/scripts/load-test.mjs`):** Added verifiable restore script (`npm run restore`) and concurrent load test (`npm run load-test`) covering main farmer/agent flows.
- **Config-Only Language Registry (`config/languages.json`, `backend/src/i18n/languages.ts`, `frontend/src/i18n/index.ts`, `export-native-review-csv.mjs`):** Adding a new language (e.g. Tigrinya or Somali) now requires only adding its entry to `config/languages.json` and a translation JSON file.
- **Documentation & Tests:** Added [`docs/THREAT_MODEL.md`](THREAT_MODEL.md), [`docs/RUNBOOK.md`](RUNBOOK.md), [`docs/DEVELOPER_ONBOARDING.md`](DEVELOPER_ONBOARDING.md), [`docs/ADMIN_GUIDE.md`](ADMIN_GUIDE.md), and `backend/tests/unit/reliability-ops.test.ts`.

## [Phase 6 - Partner Integrations & Consent-Based Sharing] - 2026-12-17
### Added
- **Mock-First Partner Integration Adapters (`backend/src/integrations/`):** Added `AgronomyGuidanceAdapter` and `PartnerChannelIntegrationAdapter` with deterministic mocks (`MockAgronomyGuidanceAdapter`, `MockPartnerChannelAdapter`) and documentation-gated live adapters that refuse to assume undocumented partner APIs.
- **Verified Farmer Production Records (`backend/src/sharing/production-record.ts`):** Generates HMAC-SHA256 signed farmer production records (plot boundaries, seasons, crops, yields, inputs) as verified JSON, signed PDF (`buildFarmerProductionRecordPdf`), and HMAC-signed expiring share links (`/api/share/:token`, `/share/[token]`), filtered strictly to granted scopes.
- **Consent Center & Audit Log (`008_partner_sharing.sql`, `001_initial_schema.sql`):** Added `consent_grants` and `consent_audit_logs` tables with RLS so nothing is shared by default, consent is shown and stamped in the farmer's language (`en`/`am`/`om`), access expires automatically or revokes in one tap (`POST /api/consent-grants/:id/revoke`), and every `grant`, `revoke`, `view`, `pdf_download`, and `link_access` is logged.
- **Read-Only Partner Accounts (`role = "partner"`):** Added read-only partner role, demo lender account (`lender@soily.demo`), strict router write/private-route isolation (`403`), `GET /api/partner/records`, `GET /api/partner/records/:id/pdf`, and the `/partner` portal UI.
- **Frontend & Legal Docs:** Added `/consent`, `/partner`, and `/share/[token]` pages with `en`/`am`/`om` i18n (`NEEDS NATIVE REVIEW`), updated `sw.js` & `LoginPage`, and added [`docs/DATA_PROTECTION_CHECKLIST.md`](DATA_PROTECTION_CHECKLIST.md) for legal review.
- **Tests:** Added `backend/tests/unit/partner-sharing.test.ts`.

## [Phase 5 - Honest Learning with Uncertainty] - 2026-12-17
### Added
- **Evaluation Harness & Shipping Gate (`backend/src/learning/eval-harness.ts`, `model-registry.ts`):** Hold-out plot evaluation (`10+` held-out plots, `2+` completed seasons, `30+` plots per crop) comparing `baseline-crop-avg-v1` vs `yield-explainable-v1` (MAE, RMSE, range coverage). Enforces keeping the live app on baseline until real harvest records meet the gate and explainable error beats baseline, plus instant switch back to baseline (`POST /api/learning/model-switch`).
- **Explainable Yield & Farmer-History Profit Models (`yield-model.ts`, `profit-model.ts`):** Yield estimates always return ranges (`[min, max]` in quintals and q/ha) using soil (calibrated when present), weather, cloud-guarded NDVI, and season activities with top reasons. Profit estimates compute revenue minus cost ranges strictly from the farmer's own harvest records (returning missing/null when no prior farmer price/cost history exists).
- **Prediction Logging & Soil Calibration (`007_learning.sql`, `001_initial_schema.sql`, `soil-calibration.ts`):** Logs every plan prediction to `prediction_logs` and links `actual_harvest_id` / `actual_yield_q` when harvest is recorded; accepts lab or test-strip soil results (`POST /api/plots/:id/calibration`) with deltas against the provider estimate.
- **History-Aware Plans (`backend/src/agronomy/rules-engine.ts`):** Summarizes `last_season_outcome` and attaches `previous_outcome` ("Tried before") badges when a rule was part of a prior harvested season plan, without auto-altering agronomic rules.
- **Frontend Learning & Calibration UI:** Updated `/plots/[id]` Season Plan cards + added `<SoilCalibrationCard />` and `/learning` Evaluation & Model Switch page with `en`/`am`/`om` i18n (`NEEDS NATIVE REVIEW`).
- **Tests:** Added `backend/tests/unit/learning.test.ts`.

## [Phase 4 - Organizations & Performance Analytics] - 2026-12-17
### Added
- **Organizations & Roles (`006_organizations.sql`, `001_initial_schema.sql`):** Added `organizations` (`cooperative`, `union`, `ngo`), `organization_members` (`admin`, `agent`, `member`), and `org_id` / `org_consent_at` consent & RLS scoping so members see only their own data and org admins/agents see only consented org records.
- **Organization & Season Analytics (`backend/src/analytics/org-analytics.ts`):** Computes plots/area, crop breakdowns (hiding groups smaller than 5 plots, showing `n` on every chart/row), production history, estimated vs actual yield, cost and revenue per quintal and per hectare, harvest completion rate, and season-over-season comparison (missing data always stays `null`, never filled in).
- **PDF & CSV Season Reports (`backend/src/reports/season-report.ts`):** Exportable UTF-8 CSV and PDF 1.4 reports per organization (`/api/orgs/:id/report.csv|pdf`) and per farmer (`/api/farmers/:id/report.csv|pdf`).
- **Frontend UI:** Added `/orgs` organization dashboard & report export, `/farmers/[id]` season-over-season farmer report page, and `SeasonComparisonCard` on `/plots/[id]/harvest` with `en`/`am`/`om` i18n (`NEEDS NATIVE REVIEW`).
- **Tests:** Added `backend/tests/unit/organizations.test.ts` and seeded demo cooperative `Ada'a Farmers Cooperative` (`admin@soily.demo`, `agent@soily.demo`, `farmer@soily.demo`).

## [Phase 3 - Non-Smartphone Channels (Telegram, SMS, IVR)] - 2026-12-17
### Added
- **Channel Adapters (`backend/src/channels/`):** Added `ChannelAdapter` interface with Telegram Bot adapter + mock (`telegram.ts`), SMS mock gateway + agreement-gated live stub (`sms.ts`), IVR mock gateway + agreement-gated live stub (`ivr.ts`), and 2-sentence script enforcement (`limitToTwoSentences`).
- **Database Schema (`005_channels.sql`, `001_initial_schema.sql`):** Added `channel_links` (phone linking + opt-in/opt-out timestamps), `channel_sessions`, and `channel_logs` with owner RLS.
- **Unified Channel Core (`backend/src/channels/channel-service.ts`):** Handles opt-in/opt-out in `en`/`am`/`om`, Watch alert fan-out, Telegram voice-in -> voice-out `"Why?"`, and the 3-question harvest flow with mandatory number read-back + `"yes"` confirmation before saving to the linked plot.
- **Spend Caps & Admin View:** Extended `backend/src/limits/usage-caps.ts` with `sms` and `ivr_minutes` caps + ETB spend estimation, added `GET /api/admin/spend`, `GET`/`POST /api/channels/links`, `POST /api/channels/links/:id/opt-in|opt-out`, `POST /api/channels/webhook/:channel`, `<ChannelLinkCard />`, and `/admin/spend`.
- **Tests:** Added `backend/tests/unit/channels.test.ts`.

## [Phase 2 - Watch] - 2026-12-17
### Added
- **Data Files:** `backend/data/crop_calendar.json` (`validated: false`, sample stages & normal rainfall/NDVI ranges for `tef`, `wheat`, `maize`, `sorghum`) and `backend/data/alert_rules.json` (`validated: false`, `dry_spell`, `heavy_rain`, `vegetation_drop`, cooldowns, and per-plot daily/weekly limits).
- **Cached Weather & Satellite Providers:** Added TTL caching (`backend/src/providers/cache.ts`), licence/rate-limit metadata (`docs/DATA_LICENCES_AND_LIMITS.md`), and strict `no_data` handling when satellite observations are cloudy (`> 40%`) or missing (never guessing).
- **Database & Repository (`004_watch.sql`, `001_initial_schema.sql`):** Added `season_activities` and `plot_indicators` tables with RLS plus `muted_alert_types` on `plots`.
- **Watch Engine (`backend/src/watch/calendar-engine.ts`, `watch-engine.ts`):** Computes `"This Week"` crop stage & next action, runs daily condition comparisons vs stage normal and peer median NDVI, enforces cooldown deduplication & alert limits, generates short text + private TTS voice audio, dispatches push/in-app via `MessagingProvider`, and records alert data in `plot_events`.
- **Explain `"Why this alert?"`:** Extended `ExplainContext` and `MockLlmProvider` with `alertId` grounding so farmers get voice explanations directly from the alert's stored data.
- **Frontend Watch UI (`frontend/src/components/WatchSection.tsx`):** Added `"This Week"` card, `"Season Activity Log"` (crop, planting date, inputs by voice or typing), Watch Alert feed with Listen button, `"Why this alert?"` link, mute toggles, and Web Notification opt-in, plus `en`/`am`/`om` i18n strings (`NEEDS NATIVE REVIEW`).
- **Tests:** Added `backend/tests/unit/watch.test.ts` covering caching, cloudy `no_data` invariance, 7-day sample replay with zero duplicates, alert muting, and voice alert explanations.

## [Phase 1 - Field Pilot Readiness] - 2026-12-17
### Added
- **Strict Rules Validation:** `assertValidAgronomyRules()` runs on server startup and supports `SOILY_RULES_PATH`, failing loudly if schema is invalid or `validated: true` still contains `SAMPLE` placeholders. Demo banner hides only when `validated === true`.
- **Offline Drafts & Sync (`frontend/src/lib/offline-sync.ts`, `public/sw.js`):** Offline drafts for plot registration (including compressed soil photo DataURLs) and harvest recording, auto-syncing when back online with a visible sync status bar in `AppHeader` and pending drafts card on `/`.
- **Low-Bandwidth Optimizations:** LocalStorage config caching for fast first paint, Next.js compression, and static-asset caching in `sw.js`.
- **Agent Tools:** Search plots/farmers (`GET /api/plots?q=...&needs_visit=true`, `GET /api/farmers?q=...`), edit farmer & plot details (`PATCH /api/farmers/:id`, `PATCH /api/plots/:id`), re-run soil & plan, and mark plots `"Needs visit"` (persisting `needs_visit` columns + `plot_events` log).
- **Advice Feedback:** `advice_feedback` table + RLS (`003_pilot_readiness.sql`), `POST`/`GET /api/plots/:id/feedback`, and `<AdviceFeedbackCard />` ("Was this helpful?" + "Report a problem") on Season Plan and Ask Why screens.
- **Production Basics:** Staging & production `.env` templates, `backend/scripts/backup-db.mjs` (`npm run backup`), `docs/DEPLOYMENT_AND_BACKUPS.md`, `backend/src/monitoring/error-tracker.ts` (`ERROR_WEBHOOK_URL`, `/api/client-errors`, enriched `/health`), daily speech/LLM spending caps (`backend/src/limits/usage-caps.ts`), and `/privacy` Consent & Privacy screen with consent withdrawal (`DELETE /api/farmers/:id`).
- **i18n CSV Export:** `frontend/scripts/export-native-review-csv.mjs` (`npm run i18n:export-csv`) exporting all `NEEDS NATIVE REVIEW` strings to `docs/translations-needs-native-review.csv`.
- **Tests:** Added `backend/tests/unit/phase1-pilot.test.ts`.

## [Phase 0 Completeness & Hooks] - 2026-12-17
### Added
- [docs/CONTEXT.md](CONTEXT.md): Canonical Soilly context, rules, and guiding principle document.
- `backend/src/providers/{weather,satellite,messaging}/`: Provider interfaces and deterministic mock implementations (`createWeatherProvider`, `createSatelliteProvider`, `createMessagingProvider`) exported from `backend/src/providers/index.ts`, completing all 7 external service provider interfaces.
- `plot_events` table and RLS policy (`plot_events_own_all`) in `backend/supabase/migrations/001_initial_schema.sql` and `002_plot_events.sql`, plus `PlotEvent` repository methods and `GET`/`POST /api/plots/:id/events` endpoints.
- `PATCH /api/plots/:id` endpoint to update plot location/geometry/details (auto-recomputing polygon area when omitted).
- `backend/tests/unit/phase0-hooks.test.ts`: Tests verifying all 7 mock providers, location -> soil -> plan -> explain updates, and `plot_events` RLS isolation.

## [Product Identity & Plot-Memory Logic Update] - 2026-12-17
### Added
- [docs/PRODUCT_IDENTITY.md](PRODUCT_IDENTITY.md): Codified Soilly's central product definition ("Plot-first. Decision-driven. Explainable. Harvest-informed.") and the rule that harvest records drive analytics and validated feedback without auto-modifying agronomic rules.
- `backend/src/analytics/harvest-analytics.ts`: Added `summarizePlotHarvests`, `resolveEffectiveLastCrop`, and `sortHarvestsNewestFirst` for deterministic plot harvest memory and yield/ETB analytics (`PlotHarvestSummary`).
- Plot Harvest Analytics card on the harvest page (`frontend/src/app/plots/[id]/harvest/page.tsx`) and a past-harvest quick chip on the Ask Why page (`frontend/src/app/plots/[id]/explain/page.tsx`) with `en` / `am` / `om` i18n strings (`NEEDS NATIVE REVIEW`).
- Unit tests in `backend/tests/unit/harvest-analytics.test.ts` and expanded rules-engine / LLM tests.

### Changed
- `backend/src/agronomy/rules-engine.ts`: `generateSeasonPlan` now accepts optional `harvests` and uses `resolveEffectiveLastCrop` for plot rotation memory while keeping agronomic rules strictly unchanged.
- `backend/src/providers/llm/types.ts` & `mock.ts`: `ExplainContext` now includes `harvests` and `harvestSummary`; system prompt and mock responder explain recorded harvest performance alongside soil snapshot and season plan rules.
- `backend/src/router.ts`: Passes `harvests` to season planning and explanation routes, and returns `harvest_summary` from `GET /api/plots/:id`, `GET /api/plots/:id/harvest`, and `POST /api/plots/:id/harvest`.
- Updated [README.md](../README.md) with the guiding product definition and [docs/PRODUCT_IDENTITY.md](PRODUCT_IDENTITY.md) link.
- Aligned [docs/pilot-plan.md](pilot-plan.md), [docs/field-test-script.md](field-test-script.md), and [docs/moa-eiar-email.md](moa-eiar-email.md) with Soilly's plot-level decision-support agent identity and analytics-only harvest learning boundary.

## [Pilot Prep Docs] - 2026-12-17
### Added
- [docs/pilot-plan.md](pilot-plan.md): One-page Meher pilot plan for Amhara and Oromia (tef and wheat, 10–20 farmers/plots, 2–3 development agents, roles, timeline, and 5 measurable success metrics).
- [docs/farmer-consent.md](farmer-consent.md): Plain-language farmer consent read-aloud script, short checkbox summary, withdrawal instructions, and Amharic/Afaan Oromo translation readiness table (`NEEDS NATIVE REVIEW`).
- [docs/field-test-script.md](field-test-script.md): Pre-pilot field test protocol covering 20–30 Amharic/Afaan Oromo voice STT/TTS recordings, a 10-minute registration walkthrough with 3 development agents, and scoring sheets.
- [docs/moa-eiar-email.md](moa-eiar-email.md): Outreach email template to the Ministry of Agriculture (MoA) and EIAR requesting HaFAS access and crop rule validation contacts.
- Updated [README.md](../README.md) with links to the pilot preparation docs and changelog.

## [Phase 0] - Baseline
### Included
- Full end-to-end Phase 0 prototype in `backend/` and `frontend/`: plot registration with timestamped consent, GPS/boundary map, compressed soil photos, top-20 cm soil snapshot with confidence levels and indicative-only photo cues, sample agronomy rules engine (`validated: false` demo banner), Amharic/Afaan Oromo/English UI and Ask Why voice Q&A, harvest recording (quintals and ETB), Supabase PostGIS/RLS schema, zero-key mock providers, Vitest unit tests, and Playwright e2e spec.
