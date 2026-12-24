# Soilly Staging, Production, Backups & Monitoring Guide

## 1. Environments (Staging vs. Production)

Run **staging** and **production** with completely separate local data directories (`SOILY_DATA_DIR`), API keys, error webhooks, and spending caps:
- **Staging template:** [`backend/.env.staging.example`](../backend/.env.staging.example) (`SOILY_ENV=staging`)
- **Production template:** [`backend/.env.production.example`](../backend/.env.production.example) (`SOILY_ENV=production`)
- **Frontend:** set `BACKEND_URL` in `frontend/.env.local` to the corresponding backend URL (`http://127.0.0.1:4000` or internal service URL). Keep all provider keys (`ISDA_*`, `ADDIS_API_KEY`, `ERROR_WEBHOOK_URL`) strictly on the backend server.

### Local SQLite Database (`soily.db`)
- The backend automatically creates and migrates all 21 tables inside `$SOILY_DATA_DIR/soily.db` on startup (`WAL` mode + `PRAGMA foreign_keys = ON`) with zero external DB setup.
- Existing `$SOILY_DATA_DIR/db.json` files are imported automatically into `soily.db` on first boot.

---

## 2. Loading Validated Agronomy Rules

1. Place your validated rules JSON at `backend/data/agronomy_rules.json` or set `SOILY_RULES_PATH=/path/to/validated_rules.json`.
2. On startup, `assertValidAgronomyRules()` validates the file strictly and **fails loudly** (refusing to start) if:
   - JSON or schema is malformed, `crops` is empty, `rule_id` or `crop` is duplicated, or pH bounds are out of order.
   - `validated: true` while `source_system`, any crop `status`, or any rule `status` still equals `"SAMPLE"`.
3. The `"Demo guidance, not validated"` banner hides **only** when `validated` is `true`.

---

## 3. Backups & Restore

### Local SQLite & Media Backup & Restore
Run from `backend/`:
```bash
npm run backup
npm run restore -- --to ./.soily-data-restored
```
`npm run backup` runs an atomic SQLite `VACUUM INTO` snapshot of `soily.db`, copies `private-media/` and the active `agronomy_rules.json` into `backend/backups/soily-backup-<timestamp>/`, and writes `manifest.json`. `npm run restore` runs `PRAGMA integrity_check` and verifies entity counts before restoring.

### Monthly Restore Drill (Staging)
1. Run `npm run restore -- --to /tmp/soily-restore-check` against the latest backup directory.
2. Point a staging backend at `SOILY_DATA_DIR=/tmp/soily-restore-check` and hit `GET /health`.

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
