# Soilly Staging, Production, Backups & Monitoring Guide

## 1. Environments (Staging vs. Production)

Run **staging** and **production** with completely separate Supabase projects, API keys, error webhooks, and spending caps:
- **Staging template:** [`backend/.env.staging.example`](../backend/.env.staging.example) (`SOILY_ENV=staging`)
- **Production template:** [`backend/.env.production.example`](../backend/.env.production.example) (`SOILY_ENV=production`)
- **Frontend:** set `BACKEND_URL` in `frontend/.env.local` to the corresponding backend URL (`http://127.0.0.1:4000` or internal service URL). Keep all provider keys (`ISDA_*`, `ADDIS_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ERROR_WEBHOOK_URL`) strictly on the backend server.

### Database Migrations (Run in Order)
1. [`backend/supabase/migrations/001_initial_schema.sql`](../backend/supabase/migrations/001_initial_schema.sql) (complete schema with all 19 tables and RLS policies)
2. Incremental migrations (if upgrading an older deployment):
   - [`002_plot_events.sql`](../backend/supabase/migrations/002_plot_events.sql)
   - [`003_pilot_readiness.sql`](../backend/supabase/migrations/003_pilot_readiness.sql)
   - [`004_watch.sql`](../backend/supabase/migrations/004_watch.sql)
   - [`005_channels.sql`](../backend/supabase/migrations/005_channels.sql)
   - [`006_organizations.sql`](../backend/supabase/migrations/006_organizations.sql)
   - [`007_learning.sql`](../backend/supabase/migrations/007_learning.sql)
   - [`008_partner_sharing.sql`](../backend/supabase/migrations/008_partner_sharing.sql)

---

## 2. Loading Validated Agronomy Rules

1. Place your validated rules JSON at `backend/data/agronomy_rules.json` or set `SOILY_RULES_PATH=/path/to/validated_rules.json`.
2. On startup, `assertValidAgronomyRules()` validates the file strictly and **fails loudly** (refusing to start) if:
   - JSON or schema is malformed, `crops` is empty, `rule_id` or `crop` is duplicated, or pH bounds are out of order.
   - `validated: true` while `source_system`, any crop `status`, or any rule `status` still equals `"SAMPLE"`.
3. The `"Demo guidance, not validated"` banner hides **only** when `validated` is `true`.

---

## 3. Backups & Restore

### Supabase (Staging & Production Postgres + Storage)
- **Automated daily Postgres backups:** Enable Supabase daily backups / Point-in-Time Recovery (PITR) on the production project.
- **Off-site logical dump (cron / CI):**
  ```bash
  pg_dump "$SUPABASE_DB_URL" --format=custom --no-owner --file="soily-$(date +%F).dump"
  ```
- **Private Storage (`plot-media` bucket):** Sync objects weekly to an encrypted backup bucket using `supabase storage` or S3-compatible sync.

### Local Zero-Key Mode Backup & Restore
Run from `backend/`:
```bash
npm run backup
npm run restore -- --to ./.soily-data-restored
```
This copies `.soily-data/` and the active `agronomy_rules.json` into `backend/backups/soily-backup-<timestamp>/` and verifies restore schema integrity cleanly.

### Monthly Restore Drill (Staging)
1. Restore the latest `.dump` into a clean staging Postgres instance (`pg_restore --clean --if-exists -d "$STAGING_DB_URL" soily-YYYY-MM-DD.dump`).
2. Verify RLS is enabled on all 10 tables and hit `GET /health`.

---

## 4. Monitoring, Error Tracking & Spending Caps

- **Health check:** `GET /health` returns `{ ok, env, zeroKeyMode, rulesValidated, rulesVersion, rulesSourceSystem, uptimeSec, usageCaps }`. Point uptime monitoring (e.g. UptimeRobot / Cloud Monitoring) at `/health` every 1–5 minutes.
- **Error tracking:** Unhandled server errors and frontend runtime errors (`POST /api/client-errors`) emit structured JSON logs and post to `ERROR_WEBHOOK_URL` (Slack, Discord, or Sentry relay) when configured.
- **Spending caps (server-side):**
  - `MAX_SPEECH_CALLS_PER_USER_DAY` (default `50`), `MAX_SPEECH_CALLS_GLOBAL_DAY` (default `500`)
  - `MAX_LLM_CALLS_PER_USER_DAY` (default `40`), `MAX_LLM_CALLS_GLOBAL_DAY` (default `400`)
  - `MAX_AUDIO_BYTES` (default `2097152` = 2 MB)
  - Requests exceeding a daily cap return HTTP `429` (`USAGE_CAP_EXCEEDED`).

---

## 5. Exporting Translations for Native Review

Run from `frontend/`:
```bash
npm run i18n:export-csv
```
This exports all strings marked `NEEDS NATIVE REVIEW` in `am.json` and `om.json` to [`docs/translations-needs-native-review.csv`](translations-needs-native-review.csv).
