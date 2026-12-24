# Soily Single-Writer Deployment Templates

> **Release Status: PRE-PILOT BLOCKED.**
> Do **not** deploy to production or recruit farmers using these templates until:
> 1. Named owners & escalation contacts replace `[UNCONFIRMED — ASSIGN BEFORE PILOT]` in [`docs/RUNBOOK.md`](../docs/RUNBOOK.md).
> 2. Exact Ethiopian pilot kebeles, crops, dates, and cooperative partner are confirmed in [`docs/pilot-plan.md`](../docs/pilot-plan.md).
> 3. Real staging/pilot domain, encrypted volume mount, `ffmpeg`, and off-host backup credentials are configured in `/etc/soily/soily.env` (never committed to git).

---

## 1. Architecture & Files

SQLite (`node:sqlite` + WAL mode under `SOILY_DATA_DIR`) requires a **single writable backend instance**:
- [`setup-host.sh`](setup-host.sh): Parameterized host bootstrap template (`--dry-run` safe locally) installing `ffmpeg`, `caddy`, `rclone`, dedicated `soily` service user, restrictive `0700`/`0600` directories, and rendered systemd units.
- [`Caddyfile`](Caddyfile): HTTPS/TLS 1.2+ reverse proxy parameterized via `{$SOILY_DOMAIN}` and upstreams `127.0.0.1:4000` (backend `/health` + `/api/webhooks/*`) and `127.0.0.1:3000` (Next.js PWA + runtime `/api/[...path]` proxy).
- [`systemd/soily-backend.service`](systemd/soily-backend.service): Single-writer backend process (`ReadWritePaths=__SOILY_DATA_DIR__`, `UMask=0077`).
- [`systemd/soily-frontend.service`](systemd/soily-frontend.service): Next.js frontend server bound strictly to `127.0.0.1:${FRONTEND_PORT}`.
- [`backup-and-sync.sh`](backup-and-sync.sh) + [`systemd/soily-backup.service`](systemd/soily-backup.service) + [`systemd/soily-backup.timer`](systemd/soily-backup.timer): Daily `02:15 UTC` AES-256-GCM encrypted SQLite + `private-media` backup + off-host sync (`rclone`, `aws-s3`, or `rsync`).
- [`../.env.example`](../.env.example): Unified environment template covering all backend, frontend, proxy, backup, and channel keys with zero committed secrets.

---

## 2. Host Prerequisites (When Provisioning a Real Server Later)

1. Provision an Ubuntu/Debian host with **OS-level encrypted storage** (LUKS or cloud KMS encrypted volume) mounted at `SOILY_DATA_DIR` (e.g., `/var/lib/soily/data`) with >= `10 GB` free disk space.
2. Point DNS `A`/`AAAA` record for your confirmed `SOILY_DOMAIN` to the host's public IP so Caddy can obtain TLS certificates (open TCP `80` and `443`; keep ports `3000` and `4000` bound to `127.0.0.1` only).
3. Provision off-host object storage (`rclone` remote, S3 bucket, or SSH/rsync vault) and an off-host password/KMS manager for `SOILY_BACKUP_ENCRYPTION_KEY`.
4. Confirm host `node -v` >= `22` (for `node:sqlite`) and `ffmpeg -version` succeeds before enabling live `Addis AI` mobile voice transcription.

---

## 3. Local Validation Procedure (Safe on Dev / CI)

Run this without touching system directories or remote hosts:

```bash
# 1. Validate all deployment scripts, unit templates, env key parity, and secret scan
bash deploy/validate-deploy.sh

# 2. Verify backend & clean-checkout AES-256-GCM backup/restore drill
cd backend
npm run build && npm test
SOILY_DATA_DIR=/tmp/soily-local-check node -e 'import("./dist/data/sqlite-repo.js").then((m) => m.findLocalUserByEmail("farmer@soily.demo"))'
SOILY_DATA_DIR=/tmp/soily-local-check SOILY_BACKUP_DIR=/tmp/soily-local-bak SOILY_BACKUP_ENCRYPTION_KEY="local-check-backup-key-2026" npm run backup
SOILY_BACKUP_DIR=/tmp/soily-local-bak SOILY_BACKUP_ENCRYPTION_KEY="local-check-backup-key-2026" npm run restore -- --to /tmp/soily-local-restored
rm -rf /tmp/soily-local-check /tmp/soily-local-bak /tmp/soily-local-restored
```
