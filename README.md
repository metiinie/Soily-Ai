# Soily — Plot-Level Agricultural Decision-Support Agent

> **Soilly** is a plot-level decision-support agent for smallholder farmers: it remembers each plot, recommends what to do this season, explains why in the farmer's language, and learns from the harvest.

**Product principle:** **Plot-first. Decision-driven. Explainable. Harvest-informed.**  
Harvest records inform plot analytics and validated agronomic feedback only — Soilly never auto-modifies agronomic rules based on a few farmers' results.

Proves the end-to-end loop on mobile-first PWA:

1. **Remembers each plot** (farmer + timestamped consent, GPS/pin/boundary map with auto-area, compressed soil photo, 3 voice/text questions, and recorded harvest history)
2. **Soil snapshot** (top 20 cm properties with `low` / `medium` / `high` confidence badges + indicative photo cues only)
3. **Recommends what to do** (rules engine reading `backend/data/agronomy_rules.json` for `wheat`, `maize`, `tef`, `sorghum`, informed by plot memory, with a visible demo banner while `validated: false`)
4. **Explains why** (voice STT/TTS + quick-question chips + grounded LLM explanation citing soil confidence, plan rules, and plot harvest history in English, Amharic `am`, or Afaan Oromo `om`)
5. **Learns from harvest** (3 questions: yield in quintals, total cost ETB, selling price ETB/quintal -> plot history timeline & harvest analytics)

---

## Folder Structure

```
Soily/
├── frontend/    # Next.js App Router PWA, Tailwind CSS, Leaflet OSM map, EN/AM/OM i18n, Playwright e2e
├── backend/     # Node HTTP + TypeScript API server, local SQLite DB, agronomy rules, providers, Vitest
└── README.md    # Project setup & documentation
```

---

## Quick Start (Zero-Key Mock Mode)

No external API keys or database credentials are required to run the full loop locally.

### 1. Start the backend (`http://127.0.0.1:4000`)
```bash
cd backend
npm install
npm run build
npm start
```

### 2. Start the frontend (`http://127.0.0.1:3000`)
In a second terminal:
```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). On `/login`, click **Demo Farmer (Bekele)** or **Demo Development Agent** to explore pre-seeded Ethiopian plots, sign in as `admin@soily.demo` (`demo-password`) for the seeded **Ada'a Farmers Cooperative** dashboard at `/orgs`, or create your own account.

In local zero-key mode:
- Data is stored locally in a SQLite database at `backend/.soily-data/soily.db` (configured via `SOILY_DATA_DIR`) and private media in `backend/.soily-data/private-media/`, strictly scoped by `owner_id`.
- Soil, speech, LLM, and vision providers run on deterministic mocks.

---

## Connecting External Providers

All external API keys live **server-side only** inside `backend/.env` (database persistence remains local in SQLite):

1. Copy environment templates:
   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env.local
   ```
2. **Local SQLite Database (`SOILY_DATA_DIR`)**:
   - Stored locally in `backend/.soily-data/soily.db` using Node's built-in `node:sqlite` (WAL mode, foreign keys enabled) — no external database server required.
   - Pre-seeded with demo accounts (`farmer@soily.demo`, `agent@soily.demo`, `admin@soily.demo`, `lender@soily.demo`), plots, and harvests; automatically imports any legacy `db.json` on first boot.
3. **Soil Provider (`SOIL_PROVIDER`)**:
   - `mock` (default): deterministic local sample soil values.
   - `isdasoil`: queries `https://api.isda-africa.com` (`POST /login`, `GET /isdasoil/v2/soilproperty?depth=0-20cm`). Requires `ISDA_USERNAME` and `ISDA_PASSWORD`.
   - `soilgrids`: queries ISRIC SoilGrids v2.0 (`https://rest.isric.org/soilgrids/v2.0/properties/query`).
   - `SOIL_FALLBACK=soilgrids|mock|none` falls back automatically if the primary soil API fails.
4. **Speech Provider (`SPEECH_PROVIDER`)**:
   - `mock` (default): returns valid playable WAV audio and sample transcripts.
   - `addis`: uses Addis AI (`https://api.addisassistant.com`) for Amharic (`am`) and Afaan Oromo (`om`) STT (`/api/v1/scribe/transcribe`) and TTS (`/api/v1/audio`). Requires `ADDIS_API_KEY`. Browser `webm`/`mp4` recordings are converted to 16 kHz mono WAV when `ffmpeg` is available on `PATH`.
   - `none`: hides the **Listen** button on Snapshot/Plan/Explain screens and falls back to typed input only.
5. **LLM Provider (`LLM_PROVIDER`)**:
   - `mock` (default): grounded responder citing plot values and confidence.
   - `addis`: uses Addis AI `/api/v1/chat_generate` with `ADDIS_API_KEY`.
   - `openai`: uses any OpenAI-compatible `/chat/completions` endpoint (`OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`).
6. **Vision Provider (`VISION_PROVIDER`)**:
   - `mock` (default): returns indicative visual surface cues only (never nutrient numbers).
   - `openai` / `gemini`: inspects the soil photo for colour, surface condition, and erosion signs; numeric nutrient keywords are stripped by `sanitizePhotoCues`.
7. **Non-Smartphone Channels (`TELEGRAM_PROVIDER`, `SMS_PROVIDER`, `IVR_PROVIDER`)**:
   - `mock` (default): all three channels run on zero-key mocks (`POST /api/channels/webhook/:channel`).
   - `TELEGRAM_PROVIDER=live` uses `TELEGRAM_BOT_TOKEN` (voice notes in, voice replies out).
   - **SMS & IVR** stay on mocks until a signed gateway agreement exists (`SMS_GATEWAY_AGREEMENT=true` / `IVR_GATEWAY_AGREEMENT=true`). Alerts and IVR scripts are capped at 2 sentences, and spoken/typed harvest numbers are always read back for confirmation before saving.
   - View daily usage, limits, and estimated spend at `/admin/spend` (`GET /api/admin/spend`).
8. **Honest Learning & Soil Calibration (Phase 5)**:
   - Minimum shipping gate: `2+` completed seasons, `30+` plots per crop, `10+` held-out plots, and lower MAE/RMSE than the crop average baseline (`baseline-crop-avg-v1`). Until real harvest records meet that gate, live plans stay on baseline and always show ranges.
   - View hold-out evaluation metrics and switch back to baseline at `/learning` (`GET /api/learning/evaluation`, `POST /api/learning/model-switch`).
   - Lab / test-strip soil calibration (`POST /api/plots/:id/calibration`) compares measured values with provider estimates, and every prediction is logged in `prediction_logs` and linked automatically on harvest.
9. **Partner Integrations & Consent Center (Phase 6)**:
   - Mock-first adapters (`backend/src/integrations/`) for agronomy guidance and partner channels require explicit partner documentation before enabling live mode (no API endpoints are ever assumed).
   - Nothing is shared by default. Farmers choose what scopes, with whom, and for how long at `/consent` (with local-language consent, one-tap revoke, HMAC-signed verification PDFs/expiring `/share/[token]` links, and a full `consent_audit_logs` trail).
   - Read-only `partner` accounts (`lender@soily.demo` demo lender on `/login`) sign in at `/partner` and see only active, unrevoked, granted fields.

---

## Replacing `backend/data/agronomy_rules.json`

All crop suitability and fertilizer/management rules live in [`backend/data/agronomy_rules.json`](backend/data/agronomy_rules.json):

- While `"validated": false`, the UI displays a prominent **"Demo guidance, not validated"** banner on the header and season plan cards.
- To deploy validated agronomic packages (e.g. Ethiopia's HaFAS or EIAR packages):
  1. Update `rules_version` and `source_note`.
  2. Replace the `crops` entries (`tef`, `wheat`, `maize`, `sorghum`) with validated `suitability` thresholds and `rules` (`rule_id`, `condition`, `text`, `reason_template`), setting `"status": "VALIDATED"`.
  3. Set `"validated": true` at the top level.

---

## Testing

```bash
# Backend unit tests (rules engine & providers)
cd backend
npm test

# Frontend production build + end-to-end mobile (360px) happy-path test
cd ../frontend
npm run build
npx playwright install chromium
npm run test:e2e
```

---

## Pilot Preparation & Product Docs

- [Soilly Context & Rules](docs/CONTEXT.md) — Core context, rules, units, stack, and working style
- [Product Identity & Principles](docs/PRODUCT_IDENTITY.md) — Plot-first, decision-driven, explainable, harvest-informed architecture and rule boundaries
- [Deployment, Backups & Monitoring](docs/DEPLOYMENT_AND_BACKUPS.md) — Staging/production setup, database backups, error tracking, spending caps, and CSV i18n export
- [Operations Runbook](docs/RUNBOOK.md) — Uptime checks, provider outage recovery, cost budgets, and backup/restore drill logs
- [Threat Model & Security](docs/THREAT_MODEL.md) — Multi-org assets, STRIDE controls, rate limiting, and high-finding fixes
- [Developer Onboarding](docs/DEVELOPER_ONBOARDING.md) — Zero-key setup, CI checks, and adding new languages via `config/languages.json`
- [Admin & Cooperative Guide](docs/ADMIN_GUIDE.md) — Organizations, roles, rules validation, `/ops`, `/learning`, and Consent Center
- [Data Licences & Limits](docs/DATA_LICENCES_AND_LIMITS.md) — Weather, satellite, soil, speech, and messaging dataset licences, caching, and missing/cloudy policy
- [Data-Protection Checklist (Legal Review)](docs/DATA_PROTECTION_CHECKLIST.md) — Consent, scope minimization, expiration, one-tap revocation, audit log, and open legal questions for counsel
- [Translations for Native Review (CSV)](docs/translations-needs-native-review.csv) — Exported `NEEDS NATIVE REVIEW` strings (`npm run i18n:export-csv` in `frontend/`)
- [Pilot-Readiness Implementation Plan](docs/PILOT_READINESS_PLAN.md) — Prioritized pre-pilot engineering, E2E/CI, offline mobile, validation, and native-review roadmap
- [Pilot Plan](docs/pilot-plan.md) — Meher pilot scope (Amhara & Oromia, tef & wheat, 10–20 plots, 2–3 DAs), roles, timeline, and 5 success metrics
- [Farmer Consent Text](docs/farmer-consent.md) — Plain-language consent script, withdrawal terms, and Amharic/Afaan Oromo translation table (`NEEDS NATIVE REVIEW`)
- [Field Test Script](docs/field-test-script.md) — 20–30 Amharic/Afaan Oromo voice STT/TTS checks, 10-minute DA walkthrough, and scoring sheets
- [MoA & EIAR Outreach Email](docs/moa-eiar-email.md) — Request for HaFAS guidance and crop rules validation contact
- [Changelog](docs/CHANGELOG.md) — Project history and phase updates
