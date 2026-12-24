#!/usr/bin/env bash
# Daily encrypted SQLite + private media backup and additive off-host sync.
# Intended to run under systemd (deploy/systemd/soily-backup.timer).
set -euo pipefail

DRY_RUN=0
ENV_FILE="${SOILY_ENV_FILE:-/etc/soily/backup.env}"
CURRENT_STEP="init"

notify_failure() {
  local exit_code=$?
  local hook="${ERROR_WEBHOOK_URL:-}"
  echo "{\"level\":\"error\",\"event\":\"backup.failed\",\"env\":\"${SOILY_ENV:-unknown}\",\"step\":\"${CURRENT_STEP}\",\"exit_code\":${exit_code}}" >&2
  if [[ "$DRY_RUN" -eq 0 && -n "$hook" ]] && command -v curl >/dev/null 2>&1; then
    local host_label
    host_label="$(hostname -s 2>/dev/null || echo unknown-host)"
    curl -fsS -m 10 -X POST -H "Content-Type: application/json" \
      -d "{\"event\":\"backup.failed\",\"host\":\"${host_label}\",\"env\":\"${SOILY_ENV:-unknown}\",\"step\":\"${CURRENT_STEP}\",\"exit_code\":${exit_code}}" \
      "$hook" >/dev/null 2>&1 || true
  fi
}
trap notify_failure ERR

usage() {
  cat <<'EOF'
Usage: deploy/backup-and-sync.sh [--env-file PATH] [--dry-run]

Runs an atomic encrypted SQLite + private media backup (via Node directly, avoiding npm
cache writes under systemd ProtectHome=yes) and copies encrypted archives off-host
without deleting remote history.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env-file)
      ENV_FILE="$2"
      shift 2
      ;;
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "[backup-and-sync] Unknown argument: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

CURRENT_STEP="load_env"
if [[ -f "$ENV_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
elif [[ "$DRY_RUN" -eq 0 ]]; then
  echo "[backup-and-sync] Missing environment file: $ENV_FILE" >&2
  exit 1
fi

SOILY_ENV="${SOILY_ENV:-staging}"
SOILY_APP_DIR="${SOILY_APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
SOILY_DATA_DIR="${SOILY_DATA_DIR:-$SOILY_APP_DIR/backend/.soily-data}"
SOILY_BACKUP_DIR="${SOILY_BACKUP_DIR:-$SOILY_APP_DIR/backend/backups}"
SOILY_OFFHOST_SYNC_TOOL="${SOILY_OFFHOST_SYNC_TOOL:-none}"
SOILY_OFFHOST_BACKUP_TARGET="${SOILY_OFFHOST_BACKUP_TARGET:-}"
SOILY_BACKUP_ENCRYPTION_KEY="${SOILY_BACKUP_ENCRYPTION_KEY:-}"
BACKUP_KEY_LEN=${#SOILY_BACKUP_ENCRYPTION_KEY}
NODE_BIN="${NODE_BIN:-$(command -v node || true)}"

if [[ -z "${RCLONE_CONFIG:-}" && -f /etc/soily/rclone.conf ]]; then
  export RCLONE_CONFIG=/etc/soily/rclone.conf
fi

CURRENT_STEP="validate_config"
if [[ "$SOILY_ENV" == "production" || "$SOILY_ENV" == "staging" ]]; then
  if [[ "$DRY_RUN" -eq 0 && "$BACKUP_KEY_LEN" -lt 16 ]]; then
    echo "[backup-and-sync] SOILY_BACKUP_ENCRYPTION_KEY (>= 16 chars) is required in $SOILY_ENV." >&2
    exit 1
  fi
fi

if [[ "$SOILY_ENV" == "production" && "$DRY_RUN" -eq 0 ]]; then
  if [[ "$SOILY_OFFHOST_SYNC_TOOL" == "none" || -z "$SOILY_OFFHOST_BACKUP_TARGET" ]]; then
    echo "[backup-and-sync] Off-host backup sync (SOILY_OFFHOST_SYNC_TOOL + SOILY_OFFHOST_BACKUP_TARGET) is required in production." >&2
    exit 1
  fi
fi

if [[ "$DRY_RUN" -eq 1 ]]; then
  echo "[backup-and-sync][dry-run] env=$SOILY_ENV app_dir=$SOILY_APP_DIR data_dir=$SOILY_DATA_DIR backup_dir=$SOILY_BACKUP_DIR sync_tool=$SOILY_OFFHOST_SYNC_TOOL target_set=$([[ -n "$SOILY_OFFHOST_BACKUP_TARGET" ]] && echo yes || echo no)"
  exit 0
fi

[[ -n "$NODE_BIN" && -x "$NODE_BIN" ]] || { echo "[backup-and-sync] node binary not found." >&2; exit 1; }

CURRENT_STEP="create_backup"
mkdir -p "$SOILY_BACKUP_DIR"
chmod 700 "$SOILY_BACKUP_DIR" || true

cd "$SOILY_APP_DIR/backend"
"$NODE_BIN" scripts/backup-db.mjs --require-encryption

# Ensure at least one backup directory exists before running off-host copy
if ! find "$SOILY_BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name 'soily-backup-*' | grep -q .; then
  echo "[backup-and-sync] Refusing off-host copy: no soily-backup-* snapshots found in $SOILY_BACKUP_DIR." >&2
  exit 1
fi

CURRENT_STEP="offhost_copy"
case "$SOILY_OFFHOST_SYNC_TOOL" in
  rclone)
    command -v rclone >/dev/null 2>&1 || { echo "[backup-and-sync] rclone is not installed." >&2; exit 1; }
    # Use `rclone copy` (additive) — NEVER `rclone sync`, so remote archives are never deleted
    # when local retention prunes older backups or a local directory is recreated.
    rclone copy "$SOILY_BACKUP_DIR" "$SOILY_OFFHOST_BACKUP_TARGET" --transfers 2
    ;;
  aws-s3)
    command -v aws >/dev/null 2>&1 || { echo "[backup-and-sync] aws CLI is not installed." >&2; exit 1; }
    # Additive sync (no --delete flag) preserves remote historical archives.
    aws s3 sync "$SOILY_BACKUP_DIR" "$SOILY_OFFHOST_BACKUP_TARGET" --only-show-errors
    ;;
  rsync)
    command -v rsync >/dev/null 2>&1 || { echo "[backup-and-sync] rsync is not installed." >&2; exit 1; }
    # Additive rsync (no --delete flag) preserves remote historical archives.
    rsync -az --chmod=D700,F600 "$SOILY_BACKUP_DIR/" "$SOILY_OFFHOST_BACKUP_TARGET/"
    ;;
  none)
    echo "[backup-and-sync] Off-host copy disabled (SOILY_OFFHOST_SYNC_TOOL=none; allowed only outside production)."
    ;;
  *)
    echo "[backup-and-sync] Unsupported SOILY_OFFHOST_SYNC_TOOL: $SOILY_OFFHOST_SYNC_TOOL" >&2
    exit 1
    ;;
esac

echo "[backup-and-sync] Completed encrypted backup and additive off-host copy (env=$SOILY_ENV, tool=$SOILY_OFFHOST_SYNC_TOOL)."
