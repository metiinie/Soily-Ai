# Soilly Operations Runbook

## 1. Health Checks & Monitoring

- **Uptime Endpoint:** `GET /health` returns HTTP `200` with `{ ok, env, zeroKeyMode, rulesValidated, rulesVersion, uptimeSec, usageCaps }`. Point uptime checks (1–5 min interval) here.
- **Ops & Provider Dashboard:** Sign in (farmer/agent/admin) and visit `/ops` (API: `GET /api/ops/status`) for:
  - Uptime and environment (`staging` / `production` / `development`)
  - Per-provider call counts, failures, failure rate (`%`), average latency (ms), and p95 latency (ms)
  - Daily ETB cost vs `DAILY_COST_BUDGET_ETB` and `MONTHLY_COST_BUDGET_ETB`
  - Team alerts (`CRITICAL` after 3 consecutive provider failures or >= 80% daily budget utilization)
  - Recent structured server & client errors (with sensitive keys redacted)
- **Alert Delivery:** Set `ERROR_WEBHOOK_URL` in `backend/.env` to forward structured JSON error/alert payloads to Slack, Discord, or an incident relay.

---

## 2. Incident Response

### Scenario A: External Provider Outage (Soil / Speech / LLM / Vision)
1. **Expected App Behaviour:** `withProviderResilience` retries transient errors safely (`runSafeJobWithRetry`), logs `provider.graceful_fallback`, records failure telemetry, and automatically falls back:
   - Soil (`isdasoil` -> `soilgrids` or `mock`)
   - LLM / Vision / Speech -> local fallback (`MockLlmProvider` / `MockVisionProvider` / `NullSpeechProvider`) so core plot workflows remain usable.
2. **Operator Action:**
   - Inspect `/ops` to see which provider entered `degraded` or `down`.
   - If the upstream vendor outage is prolonged, temporarily set `SOIL_PROVIDER=soilgrids` or `SPEECH_PROVIDER=none` / `LLM_PROVIDER=mock` in `backend/.env` and restart cleanly.

### Scenario B: Cost Budget / Usage Cap Alert (>= 80% or 100%)
1. Open `/ops` and `/admin/spend` to identify the channel (`speech`, `llm`, `sms`, `ivr_minutes`).
2. Users hitting daily limits receive HTTP `429` (`USAGE_CAP_EXCEEDED`) without crashing the UI; typed input continues to work.
3. Adjust `MAX_SPEECH_CALLS_GLOBAL_DAY`, `DAILY_COST_BUDGET_ETB`, or `MONTHLY_COST_BUDGET_ETB` if legitimate pilot volume increased.

### Scenario C: Rate Limit Spike (HTTP `429 Retry-After`)
1. Check structured logs for `"event": "security.rate_limited"`.
2. Tune `RATE_LIMIT_MAX_PER_MIN` (default `180`) or `RATE_LIMIT_SENSITIVE_PER_MIN` (default `45`) if many DAs share a single cooperative NAT IP.

---

## 3. Backup & Rehearsed Restore Procedure

### Local SQLite Database (`soily.db`)
```bash
cd backend
npm run backup
npm run restore -- --to /tmp/soily-restore-check
```
- `npm run backup` creates a consistent SQLite snapshot (`VACUUM INTO soily.db`), copies `private-media/` and active `agronomy_rules.json` to `backend/backups/soily-backup-<timestamp>/`, and writes `manifest.json`.
- `npm run restore` runs `PRAGMA integrity_check` on `soily.db`, restores the backup to `--to <dir>`, and outputs verified entity counts (`users`, `farmers`, `plots`, `harvest_records`, `organizations`, `consent_grants`, `consent_audit_logs`).

### Rehearsal Record (2026-12-24)
- Automated backup + SQLite integrity restore drill executes on every push via `.github/workflows/ci.yml`.
