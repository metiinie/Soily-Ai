# Soily Single-Writer Deployment Templates

> **Release Status: PRE-PILOT BLOCKED.**
> Do **not** deploy to production or recruit farmers using these templates until:
> 1. Named owners & escalation contacts replace `[UNCONFIRMED — ASSIGN BEFORE PILOT]` in [`docs/RUNBOOK.md`](../docs/RUNBOOK.md).
> 2. Exact Ethiopian pilot kebeles, crops, dates, and cooperative partner are confirmed in [`docs/pilot-plan.md`](../docs/pilot-plan.md).
> 3. Real staging/pilot domain, encrypted volume mount, system-wide Node >= 22, `ffmpeg`, and off-host backup credentials are configured in `/etc/soily/`.

---

## 1. Architecture, Least-Privilege Env Scoping & Files

SQLite (`node:sqlite` + WAL mode under `SOILY_DATA_DIR`) requires a **single writable backend instance**:
- [`setup-host.sh`](setup-host.sh): Parameterized Ubuntu/Debian setup (`--dry-run` safe locally) installing `ffmpeg`, `caddy`, `rclone`, dedicated `soily` service user, `0700`/`0600` directories, a Caddy systemd drop-in (`/etc/systemd/system/caddy.service.d/soily.conf`), and **least-privilege scoped env files**:
  - `/etc/soily/backend.env` (`0640 root:soily`): backend API, SQLite paths, session/signing secrets, and provider keys.
  - `/etc/soily/frontend.env` (`0640 root:soily`): only `FRONTEND_PORT`, `PORT`, `BACKEND_URL`, `SOILY_BACKEND_URL` (no backend/provider/backup secrets).
  - `/etc/soily/backup.env` (`0640 root:soily`): backup key, off-host target, `RCLONE_CONFIG`, and optional `ERROR_WEBHOOK_URL`.
  - `/etc/soily/caddy.env` (`0644 root:root`): non-secret `SOILY_DOMAIN` and loopback upstreams only.
- [`Caddyfile`](Caddyfile): HTTPS/TLS 1.2+ reverse proxy parameterized via `{$SOILY_DOMAIN}` with security headers, 10 MB upload cap, `/health` and `/api/channels/webhook/*` routed directly to `127.0.0.1:4000`, and UI + `/api/*` routed to `127.0.0.1:3000`.
- [`systemd/soily-backend.service`](systemd/soily-backend.service): Single-writer backend process (`ReadWritePaths=__SOILY_DATA_DIR__`, `UMask=0077`).
- [`systemd/soily-frontend.service`](systemd/soily-frontend.service): Next.js frontend server (`NODE_ENV=production`) bound strictly to `127.0.0.1:${FRONTEND_PORT:-3000}`.
- [`backup-and-sync.sh`](backup-and-sync.sh) + [`systemd/soily-backup.service`](systemd/soily-backup.service) + [`systemd/soily-backup.timer`](systemd/soily-backup.timer): Daily `02:15 UTC` AES-256-GCM encrypted SQLite + `private-media` backup (invoking Node directly without npm cache writes), **additive** off-host sync (`rclone copy` / non-deleting `aws s3 sync` / non-deleting `rsync`), and `ERR` webhook failure alert (`ERROR_WEBHOOK_URL`).
- [`../.env.example`](../.env.example): Unified environment template covering all backend, frontend, proxy, backup, and channel keys with zero committed secrets.

---

## 2. Host Prerequisites (When Provisioning a Real Server Later)

1. Provision an Ubuntu/Debian host with **OS-level encrypted storage** (LUKS or cloud KMS encrypted volume) mounted at `SOILY_DATA_DIR` (e.g., `/var/lib/soily/data`) with >= `10 GB` free disk space.
2. Install Node.js >= `22` system-wide (`/usr/bin/node`, not under `/home` or `/root` so systemd `ProtectHome=yes` stays enabled) and verify `ffmpeg -version`.
3. Point DNS `A`/`AAAA` record for your confirmed `SOILY_DOMAIN` to the host's public IP so Caddy can obtain TLS certificates (open TCP `80` and `443`; keep ports `3000` and `4000` bound to `127.0.0.1` only).
4. Provision off-host object storage (`rclone` config at `/etc/soily/rclone.conf` `0600`, S3 bucket, or SSH/rsync vault) and an off-host secret vault for `SOILY_BACKUP_ENCRYPTION_KEY`.

---

## 3. Local Validation Procedure (Safe on Dev / CI)

Run this without touching system directories or remote hosts:

```bash
# 1. Validate all deployment scripts, negative safety guards, Caddyfile routing, env parity & secret scan
bash deploy/validate-deploy.sh

# 2. Verify backend tests (including encrypted backup, WAL sidecar cleanup & Secure cookie tests)
cd backend
npm run build && npm test

# 3. Clean-checkout encrypted backup/restore rehearsal
SOILY_DATA_DIR=/tmp/soily-local-check node -e 'import("./dist/data/sqlite-repo.js").then((m) => m.findLocalUserByEmail("farmer@soily.demo"))'
SOILY_DATA_DIR=/tmp/soily-local-check SOILY_BACKUP_DIR=/tmp/soily-local-bak SOILY_BACKUP_ENCRYPTION_KEY="local-check-backup-key-2026" npm run backup
SOILY_BACKUP_DIR=/tmp/soily-local-bak SOILY_BACKUP_ENCRYPTION_KEY="local-check-backup-key-2026" npm run restore -- --to /tmp/soily-local-restored
rm -rf /tmp/soily-local-check /tmp/soily-local-bak /tmp/soily-local-restored
```
