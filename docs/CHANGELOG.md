# Changelog

All notable changes to Soilly are documented in this file.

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
