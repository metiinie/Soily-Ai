# Soilly Operations Runbook

## 1. Temporary Role-Based Responsibilities & Unconfirmed Contacts

> **Launch & Deployment Status: BLOCKED.**
> Production deployment and real farmer pilot recruitment remain **blocked** until all `[UNCONFIRMED — ASSIGN BEFORE PILOT]` operational owners, escalation channels, confirmed host domain, encrypted volume mount, and off-host backup destination are formally filled in below.

| Role (Temporary Responsibility Slot) | Operational Responsibility | Assigned Owner | Escalation Contact |
|---|---|---|---|
| **Engineering On-Call** *(role slot)* | App uptime, `/ops` alerts, Caddy TLS, `ffmpeg`, encrypted backups & restores, incident containment | `[UNCONFIRMED — ASSIGN BEFORE PILOT]` | `[UNCONFIRMED — BACKUP ENGINEER]` |
| **Pilot Lead** *(role slot)* | DA training/rehearsal verification, daily check-ins, network/sync escalations, Gate A–E readiness | `[UNCONFIRMED — ASSIGN BEFORE PILOT]` | `[UNCONFIRMED — ALT LEAD]` |
| **Cooperative / Kebele Focal** *(role slot)* | Local farmer trust contact, consent Q&A, community withdrawal requests | `[UNCONFIRMED — ASSIGN BEFORE PILOT]` | `[UNCONFIRMED — COOP DESK]` |
| **Data Protection Lead** *(role slot)* | Consent version review, partner export sign-off, breach notification & deletion enforcement | `[UNCONFIRMED — ASSIGN BEFORE PILOT]` | `[UNCONFIRMED — LEGAL CONTACT]` |

**Escalation Target SLA:** Once assigned, DAs escalate blocking registration/sync or privacy concerns to the Pilot Lead within **2 hours**; Pilot Lead escalates host/data incidents to Engineering On-Call immediately. Until named individuals occupy these roles, only local development/CI verification may run.

---

## 2. Health Checks, TLS & Monitoring

- **Public Uptime Endpoint:** `GET /health` returns HTTP `200` with `{ ok, env, database: "sqlite", rulesValidated, rulesVersion, uptimeSec }`. In `SOILY_ENV=production`, internal `usageCaps` spend/call counters and config flags are intentionally omitted so unauthenticated callers never see internal telemetry. Point external uptime checks (1–5 min interval) here.
- **Authenticated Ops & Provider Dashboard:** Sign in (`agent`/`admin`/`farmer` per route policy) and visit `/ops` (API: `GET /api/ops/status`) for:
  - Uptime and environment (`staging` / `production` / `development`)
  - Per-provider call counts, failures, failure rate (`%`), average/p95 latency (ms), and circuit-breaker state
  - Daily ETB cost vs `DAILY_COST_BUDGET_ETB` and `MONTHLY_COST_BUDGET_ETB`
  - Team alerts (`CRITICAL` after 3 consecutive provider failures or >= 80% daily budget utilization)
  - Recent structured server & client errors (with sensitive tokens redacted)
- **Alert Delivery:** Set `ERROR_WEBHOOK_URL` in `backend/.env` to forward structured JSON error/alert payloads to the incident channel.
- **TLS Termination:** Place a reverse proxy (Caddy/Nginx/managed ALB) with TLS 1.2+ in front of Node (`PORT=4000`), forwarding `X-Forwarded-Proto: https`, HSTS headers, and enforcing HTTPS for all web, API, and webhook traffic.

---

## 3. Single-Writer SQLite Storage, Disk Capacity & Permissions

- **Deployment Topology:** Run a **single writable Node backend process** against a persistent POSIX volume (`SOILY_DATA_DIR`), never horizontally scaled across separate local SQLite files.
- **Host Permissions & Encryption at Rest:** Restrict `SOILY_DATA_DIR` permissions (`chmod 700` on directories, `chmod 600` on `soily.db` and `private-media/*`, enforced automatically on restore) on an encrypted host volume (LUKS / cloud KMS disk encryption).
- **Disk Capacity Thresholds:** Monitor `df -h` on the persistent volume:
  - Warn at **70%** utilization; alert critically at **85%**.
  - Compressed farmer photos target `~60–150 KB` (`max 5 MB` upload enforced server-side); reserve at least `10 GB` free for pilot DB + encrypted backups + WAL growth.

---

## 4. Encrypted Backup, Retention & Isolated Restore Drill

### Daily Encrypted Backup (`deploy/backup-and-sync.sh` & `npm run backup`)
Host templates in [`deploy/`](../deploy/README.md) (`deploy/systemd/soily-backup.timer`, `deploy/backup-and-sync.sh`, `deploy/Caddyfile`, `deploy/setup-host.sh`) parameterize single-writer systemd execution, Caddy HTTPS termination, `ffmpeg`, `0700`/`0600` permissions, and daily `02:15 UTC` encrypted backups + off-host sync (`rclone` / `aws-s3` / `rsync`).

Configure daily cron or `systemd` timer on a real provisioned host only after assigning real secrets (`SOILY_BACKUP_ENCRYPTION_KEY` >= 16 chars) and an off-host target (`SOILY_OFFHOST_BACKUP_TARGET`):
```bash
cd backend
SOILY_ENV=production \
SOILY_DATA_DIR=/var/lib/soily/data \
SOILY_BACKUP_DIR=/var/backups/soily \
SOILY_BACKUP_ENCRYPTION_KEY="<strong-secret-key>" \
SOILY_BACKUP_RETENTION_DAYS=30 \
npm run backup
```
- Creates an atomic SQLite snapshot via `VACUUM INTO`, bundles `private-media/` + active `agronomy_rules.json`, encrypts `soily-data.enc` using **AES-256-GCM** (`scrypt` KDF + random salt/IV + auth tag), removes plaintext staging files, records SHA-256 checksums in `manifest.json`, sets `0700`/`0600` permissions, and prunes backups older than `SOILY_BACKUP_RETENTION_DAYS` (always retaining the newest backup).
- **Fail-closed:** In `SOILY_ENV=production`, `npm run backup` refuses to run without `SOILY_BACKUP_ENCRYPTION_KEY`. Copy `SOILY_BACKUP_DIR` off-host daily to separate encrypted object storage.

### Isolated Restore Verification (`npm run restore`)
To rehearse or recover onto an isolated host/directory from a clean checkout:
```bash
cd backend
SOILY_BACKUP_DIR=/var/backups/soily \
SOILY_BACKUP_ENCRYPTION_KEY="<strong-secret-key>" \
npm run restore -- --to /tmp/soily-restore-check
```
- Verifies `ciphertext_sha256` and decrypts `soily-data.enc` in isolated staging first.
- Runs SQLite `PRAGMA integrity_check`, verifies `soily.db` SHA-256, checks every non-demo `plot_media.storage_path` exists under restored `private-media/` (failing closed if any referenced media is missing), and reports row counts (`users`, `farmers`, `plots`, `harvest_records`, `organizations`, `consent_grants`, `consent_audit_logs`).
- **Recovery Targets (Pilot):** **RPO <= 24h** (daily off-host encrypted backup), **RTO <= 30 min** (provision host + restore + DNS/proxy cutover).

---

## 5. Secret Rotation Schedule

| Secret / Credential | Rotation Cadence | Impact & Procedure |
|---|---|---|
| `SOILY_SESSION_SECRET` | Every 90 days or immediately on compromise | Update `backend/.env`, restart service (existing sessions expire and users re-authenticate cleanly) |
| `SOILY_RECORD_SIGNING_SECRET` | Every 90 days or on leak | Rotate in `backend/.env` |
| `SOILY_BACKUP_ENCRYPTION_KEY` | Every 180 days (keep prior key in vault for historical archives) | Rotate key for new backups; label archive manifest date against key version in secret manager |
| `ISDA_*`, `ADDIS_API_KEY`, `OPENAI_API_KEY` | Every 90–180 days | Rotate at provider console -> update `backend/.env` -> run `npm run prov01:smoke` |
| `TELEGRAM_WEBHOOK_SECRET` / `CHANNEL_WEBHOOK_SECRET` | Every 90 days | Update webhook registration & `backend/.env` atomically |

---

## 6. Deploy & Rollback Procedure

### Safe Deploy
1. Run an on-demand encrypted backup before touching code or schema (`npm run backup`).
2. Pull verified release commit SHA on target host; check `node -v` supports `node:sqlite`.
3. Build backend (`cd backend && npm ci && npm run build`) and frontend (`cd frontend && npm ci && npm run build`).
4. Confirm `SOILY_RULES_PATH` points to intended rules (`validated: false` unless MoA/EIAR sign-off is on file).
5. Restart the single writable backend & frontend processes cleanly and verify `GET /health` returns HTTP `200` and expected `rulesValidated` / `rulesVersion`.

### Rollback
1. If migration/schema or UI breaks after deploy: stop backend/frontend, check out previous known-good release SHA, and rebuild.
2. Restore pre-deploy `soily-data/` using `npm run restore -- --from <pre-deploy-backup> --to $SOILY_DATA_DIR` if schema changed.
3. Restart services, verify `/health`, and test login + reopening an existing plot.

---

## 7. Incident Reporting & Data Breach Response

### Operational Incident Playbooks
1. **External Provider Outage (Soil / Speech / LLM / Vision):** `withProviderResilience` retries transient faults and opens a 5-minute circuit breaker after 3 consecutive failures (`provider.circuit_open_fallback`), falling back safely (`soilgrids` / `mock` / typed input). Check `/ops`; set `SPEECH_PROVIDER=none` or `LLM_PROVIDER=mock` in `backend/.env` if prolonged.
2. **Cost Budget / Usage Cap Alert (>= 80% or 100%):** Check `/ops` and `/admin/spend`. Adjust `MAX_SPEECH_CALLS_GLOBAL_DAY` or `DAILY_COST_BUDGET_ETB` only with Pilot Lead approval.
3. **Rate Limit Spike (HTTP `429 Retry-After`):** Inspect structured logs for `security.rate_limited` and tune `RATE_LIMIT_MAX_PER_MIN` if DAs share one cooperative NAT IP.

### Suspected Data Breach / Unauthorized Access Response
1. **Contain (0–30 min):** Isolate affected service/host or block offending IPs at reverse proxy; disable compromised accounts; rotate `SOILY_SESSION_SECRET`, API keys, and webhook secrets immediately.
2. **Preserve Evidence (30–120 min):** Snapshot logs, `consent_audit_logs`, and an encrypted backup for forensic investigation (never overwrite audit tables).
3. **Assess Scope:** Identify affected farmer/plot IDs, uploaded media, or organizations.
4. **Notify & Remediate:** Report to Pilot Lead & Data Protection Lead within **2 hours**; notify affected cooperative/farmers per Ethiopian partner/data-protection obligations; honor consent withdrawal requests (`/consent`) immediately.

---

## 8. Offline vs. Online Connectivity Boundaries

- **Works offline:** Cached shell routes (`sw.js`), queueing plot registrations (with compressed soil photos up to size limit) and harvest records (`offline-sync.ts`), and manual Lat/Lon coordinate capture (`PlotMap.tsx`). Drafts use client-generated `client_draft_id` keys so reconnect sync is idempotent and auth expiry preserves queued drafts cleanly.
- **Requires connectivity:** Live GIS soil snapshot (`iSDAsoil`/`SoilGrids`), season plan generation, remote voice STT/TTS (`VoiceOrTextInput` disables remote mic offline and offers typed input), and Ask Why explanations.
