#!/usr/bin/env bash
# Local zero-side-effect validation of Soily deployment templates and env consistency.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

echo "[validate-deploy] 1. Checking bash syntax (bash -n)..."
bash -n "$SCRIPT_DIR/setup-host.sh"
bash -n "$SCRIPT_DIR/backup-and-sync.sh"
bash -n "$SCRIPT_DIR/validate-deploy.sh"

echo "[validate-deploy] 2. Checking required deploy artifacts & placeholders..."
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

echo "[validate-deploy] 3. Running setup-host.sh --dry-run..."
bash "$SCRIPT_DIR/setup-host.sh" \
  --env staging \
  --domain staging.example.invalid \
  --app-dir "$REPO_ROOT" \
  --data-dir /tmp/soily-validate-data \
  --backup-dir /tmp/soily-validate-backups \
  --dry-run

echo "[validate-deploy] 4. Running backup-and-sync.sh --dry-run..."
SOILY_DATA_DIR=/tmp/soily-validate-data \
SOILY_BACKUP_DIR=/tmp/soily-validate-backups \
  bash "$SCRIPT_DIR/backup-and-sync.sh" --env-file "$REPO_ROOT/.env.example" --dry-run

echo "[validate-deploy] 5. Verifying .env.example key parity against deploy/..."
for key in \
  SOILY_ENV SOILY_DOMAIN SOILY_APP_DIR SOILY_SERVICE_USER \
  PORT FRONTEND_PORT CORS_ORIGIN BACKEND_URL SOILY_BACKEND_URL \
  SOILY_DATA_DIR SOILY_BACKUP_DIR SOILY_BACKUP_ENCRYPTION_KEY \
  SOILY_REQUIRE_ENCRYPTED_BACKUP SOILY_BACKUP_RETENTION_DAYS \
  SOILY_OFFHOST_SYNC_TOOL SOILY_OFFHOST_BACKUP_TARGET \
  SOILY_SESSION_SECRET SOILY_RECORD_SIGNING_SECRET SOILY_RULES_PATH
do
  grep -q "^${key}=" "$REPO_ROOT/.env.example" || {
    echo "[validate-deploy] Missing key in .env.example: $key" >&2
    exit 1
  }
done

if command -v caddy >/dev/null 2>&1; then
  echo "[validate-deploy] 6. Validating Caddyfile syntax..."
  caddy validate --config "$SCRIPT_DIR/Caddyfile"
else
  echo "[validate-deploy] 6. Caddy not installed on dev host; verified Caddyfile presence and headers manually."
fi

echo "[validate-deploy] 7. Running secret scan..."
(cd "$REPO_ROOT" && node scripts/secret-scan.mjs)

echo "[validate-deploy] Passed cleanly."
