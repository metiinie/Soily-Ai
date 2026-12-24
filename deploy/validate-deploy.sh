#!/usr/bin/env bash
# Local zero-side-effect validation of Soily deployment templates, security invariants, and env consistency.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

echo "[validate-deploy] 1. Checking bash syntax (bash -n)..."
bash -n "$SCRIPT_DIR/setup-host.sh"
bash -n "$SCRIPT_DIR/backup-and-sync.sh"
bash -n "$SCRIPT_DIR/validate-deploy.sh"

echo "[validate-deploy] 2. Checking required deploy artifacts..."
for f in \
  "$REPO_ROOT/.env.example" \
  "$SCRIPT_DIR/Caddyfile" \
  "$SCRIPT_DIR/README.md" \
  "$SCRIPT_DIR/systemd/soily-backend.service" \
  "$SCRIPT_DIR/systemd/soily-frontend.service" \
  "$SCRIPT_DIR/systemd/soily-backup.service" \
  "$SCRIPT_DIR/systemd/soily-backup.timer"
do
  [[ -f "$f" ]] || { echo "[validate-deploy] Missing required file: $f" >&2; exit 1; }
done

echo "[validate-deploy] 3. Running setup-host.sh --dry-run and safety guard checks..."
bash "$SCRIPT_DIR/setup-host.sh" \
  --env staging \
  --domain staging.example.invalid \
  --app-dir "$REPO_ROOT" \
  --data-dir /tmp/soily-validate-data \
  --backup-dir /tmp/soily-validate-backups \
  --node-bin /usr/bin/node \
  --dry-run

# Negative checks: invalid user or missing domain must fail cleanly
if bash "$SCRIPT_DIR/setup-host.sh" --domain "" --dry-run >/dev/null 2>&1; then
  echo "[validate-deploy] Expected setup-host.sh to reject empty --domain" >&2
  exit 1
fi
if bash "$SCRIPT_DIR/setup-host.sh" --domain staging.example.invalid --service-user "bad user" --dry-run >/dev/null 2>&1; then
  echo "[validate-deploy] Expected setup-host.sh to reject invalid --service-user" >&2
  exit 1
fi

echo "[validate-deploy] 4. Running backup-and-sync.sh --dry-run & destructive-sync checks..."
SOILY_DATA_DIR=/tmp/soily-validate-data \
SOILY_BACKUP_DIR=/tmp/soily-validate-backups \
  bash "$SCRIPT_DIR/backup-and-sync.sh" --env-file "$REPO_ROOT/.env.example" --dry-run

if grep -v '^[[:space:]]*#' "$SCRIPT_DIR/backup-and-sync.sh" | grep -qE "rclone sync|--delete"; then
  echo "[validate-deploy] Forbidden destructive sync flag/command found in backup-and-sync.sh" >&2
  exit 1
fi

echo "[validate-deploy] 5. Checking Caddy webhook path & systemd isolation invariants..."
grep -q "handle /api/channels/webhook/\*" "$SCRIPT_DIR/Caddyfile" || {
  echo "[validate-deploy] Caddyfile must match /api/channels/webhook/* (router.ts webhook path)" >&2
  exit 1
}
if grep -q "handle /api/webhooks/\*" "$SCRIPT_DIR/Caddyfile"; then
  echo "[validate-deploy] Caddyfile contains stale /api/webhooks/* route" >&2
  exit 1
fi
grep -q "ReadWritePaths=__SOILY_DATA_DIR__ __SOILY_BACKUP_DIR__" "$SCRIPT_DIR/systemd/soily-backup.service" || {
  echo "[validate-deploy] soily-backup.service must allow ReadWritePaths on __SOILY_DATA_DIR__ for SQLite WAL lock" >&2
  exit 1
}
grep -q "Environment=NODE_ENV=production" "$SCRIPT_DIR/systemd/soily-frontend.service" || {
  echo "[validate-deploy] soily-frontend.service must set NODE_ENV=production" >&2
  exit 1
}

echo "[validate-deploy] 6. Verifying .env.example key parity against deploy/..."
for key in \
  SOILY_ENV SOILY_DOMAIN SOILY_APP_DIR SOILY_SERVICE_USER \
  PORT FRONTEND_PORT CORS_ORIGIN BACKEND_URL SOILY_BACKEND_URL \
  SOILY_DATA_DIR SOILY_BACKUP_DIR SOILY_BACKUP_ENCRYPTION_KEY \
  SOILY_REQUIRE_ENCRYPTED_BACKUP SOILY_BACKUP_RETENTION_DAYS \
  SOILY_OFFHOST_SYNC_TOOL SOILY_OFFHOST_BACKUP_TARGET RCLONE_CONFIG \
  SOILY_COOKIE_SECURE SOILY_SESSION_SECRET SOILY_RECORD_SIGNING_SECRET SOILY_RULES_PATH
do
  grep -q "^${key}=" "$REPO_ROOT/.env.example" || {
    echo "[validate-deploy] Missing key in .env.example: $key" >&2
    exit 1
  }
done

if command -v caddy >/dev/null 2>&1; then
  echo "[validate-deploy] 7. Validating Caddyfile syntax..."
  caddy validate --config "$SCRIPT_DIR/Caddyfile"
else
  echo "[validate-deploy] 7. Caddy CLI not installed locally; structural checks passed."
fi

echo "[validate-deploy] 8. Running secret scan..."
(cd "$REPO_ROOT" && node scripts/secret-scan.mjs)

echo "[validate-deploy] Passed cleanly."
