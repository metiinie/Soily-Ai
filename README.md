# Soily Phase 0

A mobile-first PWA for smallholder farmers and development agents in Ethiopia. Proves one end-to-end loop:

1. **Register a plot** (farmer + timestamped consent, GPS/pin/boundary map with auto-area, compressed soil photo, 3 voice/text questions)
2. **Soil snapshot** (top 20 cm properties with `low` / `medium` / `high` confidence badges + indicative photo cues only)
3. **Season plan** (rules engine reading `data/agronomy_rules.json` for `wheat`, `maize`, `tef`, `sorghum`, with a visible demo banner while `validated: false`)
4. **Ask "Why?"** (voice STT/TTS + quick-question chips + grounded LLM explanation in English, Amharic `am`, or Afaan Oromo `om`)
5. **Record harvest** (3 questions: yield in quintals, total cost ETB, selling price ETB/quintal -> plot history timeline)

---

## Quick Start (Zero-Key Mock Mode)

No external API keys or database credentials are required to run the full loop locally:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). On `/login`, click **Demo Farmer (Bekele)** or **Demo Development Agent** to explore pre-seeded Ethiopian plots, or create your own account.

In zero-key mode:
- Data is stored locally in `.soily-data/db.json` and private media in `.soily-data/private-media/`, strictly scoped by `owner_id` (simulating Postgres RLS).
- Soil, speech, LLM, and vision providers run on deterministic mocks.

---

## Connecting Real Supabase & External Providers

1. Copy `.env.example` to `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
2. **Supabase (Postgres + PostGIS + Auth + Storage + RLS)**:
   - Create a Supabase project and run [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql) in the SQL Editor.
   - Optionally run [`supabase/seed.sql`](supabase/seed.sql) after creating a user profile.
   - Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`.
3. **Soil Provider (`SOIL_PROVIDER`)**:
   - `mock` (default): deterministic local sample soil values.
   - `isdasoil`: queries `https://api.isda-africa.com` (`POST /login`, `GET /isdasoil/v2/soilproperty?depth=0-20cm`). Requires `ISDA_USERNAME` and `ISDA_PASSWORD`.
   - `soilgrids`: queries ISRIC SoilGrids v2.0 (`https://rest.isric.org/soilgrids/v2.0/properties/query`).
   - `SOIL_FALLBACK=soilgrids|mock|none` automatically falls back if the primary soil API fails.
4. **Speech Provider (`SPEECH_PROVIDER`)**:
   - `mock` (default): returns valid playable WAV audio and sample transcripts.
   - `addis`: uses Addis AI (`https://api.addisassistant.com`) for Amharic (`am`) and Afaan Oromo (`om`) STT (`/api/v1/scribe/transcribe`) and TTS (`/api/v1/audio`). Requires `ADDIS_API_KEY`. Browser `webm`/`mp4` recordings are converted to 16 kHz mono WAV when `ffmpeg` is available on `PATH`.
   - `none`: hides the **Listen** button on Snapshot/Plan/Explain screens and falls back to typed input only.
5. **LLM Provider (`LLM_PROVIDER`)**:
   - `mock` (default): grounded template responder citing plot values and confidence.
   - `addis`: uses Addis AI `/api/v1/chat_generate` with `ADDIS_API_KEY`.
   - `openai`: uses any OpenAI-compatible `/chat/completions` endpoint (`OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`).
6. **Vision Provider (`VISION_PROVIDER`)**:
   - `mock` (default): returns indicative visual surface cues only (never nutrient numbers).
   - `openai` / `gemini`: inspects the soil photo for colour, surface condition, and erosion signs; numeric nutrient keywords are stripped by `sanitizePhotoCues`.

All provider API keys are **server-only** and never exposed via `NEXT_PUBLIC_*`.

---

## Replacing `data/agronomy_rules.json`

All crop suitability and fertilizer/management rules live in [`data/agronomy_rules.json`](data/agronomy_rules.json):

- While `"validated": false`, the UI displays a prominent **"Demo guidance, not validated"** banner on the header and season plan cards.
- To deploy validated agronomic packages (e.g. Ethiopia's HaFAS or EIAR crop/fertilizer packages):
  1. Update `rules_version` and `source_note`.
  2. Replace the `crops` array entries (`tef`, `wheat`, `maize`, `sorghum`) with validated `suitability` thresholds and `rules` (`rule_id`, `condition`, `text`, `reason_template`), setting `"status": "VALIDATED"`.
  3. Set `"validated": true` at the top level.

---

## Testing

```bash
# Unit tests (rules engine & providers)
npm test

# Production build check
npm run build

# End-to-end mobile (360px) happy-path test
npx playwright install chromium
npm run test:e2e
```
