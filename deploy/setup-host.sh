#!/usr/bin/env bash
# Parameterized single-writer host setup template for Ubuntu/Debian.
# IMPORTANT: Do NOT run against an unconfigured or unspecified host.
# Production deployment remains blocked until owners, domain, volume, and pilot details are confirmed.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

DRY_RUN=0
SOILY_ENV="${SOILY_ENV:-staging}"
SOILY_DOMAIN="${SOILY_DOMAIN:-}"
SOILY_APP_DIR="${SOILY_APP_DIR:-/opt/soily-ai}"
SOILY_SERVICE_USER="${SOILY_SERVICE_USER:-soily}"
SOILY_DATA_DIR="${SOILY_DATA_DIR:-/var/lib/soily/data}"
SOILY_BACKUP_DIR="${SOILY_BACKUP_DIR:-/var/backups/soily}"
SOILY_ENV_FILE="${SOILY_ENV_FILE:-/etc/soily/soily.env}"
FRONTEND_PORT="${FRONTEND_PORT:-3000}"
PORT="${PORT:-4000}"

usage() {
  cat <<'EOF'
Usage: deploy/setup-host.sh --domain HOSTNAME [options]

Options:
  --env staging|production       Target environment (default: staging)
  --domain HOSTNAME              Public HTTPS domain for Caddy TLS (required)
  --app-dir PATH                 Repo checkout directory on host (default: /opt/soily-ai)
  --data-dir PATH                Persistent encrypted volume path for SQLite + media (default: /var/lib/soily/data)
  --backup-dir PATH              Local staging path for encrypted backups (default: /var/backups/soily)
  --service-user NAME            Dedicated OS user for single-writer service (default: soily)
  --env-file PATH                Env file path rendered on host (default: /etc/soily/soily.env)
  --dry-run                      Validate inputs and print planned host steps without modifying the system
  -h, --help                     Show this help
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env) SOILY_ENV="$2"; shift 2 ;;
    --domain) SOILY_DOMAIN="$2"; shift 2 ;;
    --app-dir) SOILY_APP_DIR="$2"; shift 2 ;;
    --data-dir) SOILY_DATA_DIR="$2"; shift 2 ;;
    --backup-dir) SOILY_BACKUP_DIR="$2"; shift 2 ;;
    --service-user) SOILY_SERVICE_USER="$2"; shift 2 ;;
    --env-file) SOILY_ENV_FILE="$2"; shift 2 ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "[setup-host] Unknown option: $1" >&2; usage >&2; exit 1 ;;
  esac
done

if [[ "$SOILY_ENV" != "staging" && "$SOILY_ENV" != "production" ]]; then
  echo "[setup-host] --env must be 'staging' or 'production' (got '$SOILY_ENV')." >&2
  exit 1
fi

if [[ -z "$SOILY_DOMAIN" ]]; then
  echo "[setup-host] --domain is required (no default real hostname assumed)." >&2
  exit 1
fi

if [[ "$DRY_RUN" -eq 0 ]]; then
  if [[ "$(id -u)" -ne 0 ]]; then
    echo "[setup-host] Must run as root on the target host (or pass --dry-run locally)." >&2
    exit 1
  fi
  if [[ "$SOILY_DOMAIN" == *.example.invalid || "$SOILY_DOMAIN" == *.example.org ]]; then
    echo "[setup-host] Refusing live setup with placeholder domain '$SOILY_DOMAIN'." >&2
    exit 1
  fi
  if [[ "$SOILY_ENV" == "production" && "${SOILY_CONFIRM_PROD_DETAILS:-false}" != "true" ]]; then
    echo "[setup-host] Production deployment is BLOCKED until owners, pilot scope, and consent approvals are confirmed (set SOILY_CONFIRM_PROD_DETAILS=true only after Gate sign-off)." >&2
    exit 1
  fi
fi

render_unit() {
  local src="$1"
  local dst="$2"
  sed \
    -e "s|__SOILY_SERVICE_USER__|${SOILY_SERVICE_USER}|g" \
    -e "s|__SOILY_APP_DIR__|${SOILY_APP_DIR}|g" \
    -e "s|__SOILY_ENV_FILE__|${SOILY_ENV_FILE}|g" \
    -e "s|__SOILY_DATA_DIR__|${SOILY_DATA_DIR}|g" \
    -e "s|__SOILY_BACKUP_DIR__|${SOILY_BACKUP_DIR}|g" \
    "$src" > "$dst"
}

if [[ "$DRY_RUN" -eq 1 ]]; then
  tmp_render="$(mktemp -d)"
  trap 'rm -rf "$tmp_render"' EXIT
  for unit in soily-backend.service soily-frontend.service soily-backup.service soily-backup.timer; do
    render_unit "$SCRIPT_DIR/systemd/$unit" "$tmp_render/$unit"
    if grep -q '__SOILY_' "$tmp_render/$unit"; then
      echo "[setup-host][dry-run] Unrendered placeholder remained in $unit" >&2
      exit 1
    fi
  done
  echo "[setup-host][dry-run] Verified unit rendering and parameters:"
  echo "  env=$SOILY_ENV domain=$SOILY_DOMAIN user=$SOILY_SERVICE_USER app_dir=$SOILY_APP_DIR data_dir=$SOILY_DATA_DIR backup_dir=$SOILY_BACKUP_DIR env_file=$SOILY_ENV_FILE ports=${FRONTEND_PORT}/${PORT}"
  echo "[setup-host][dry-run] No host packages, users, directories, or firewall rules were modified."
  exit 0
fi

# Live host provisioning steps (only runs when invoked explicitly on target Linux host as root)
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y --no-install-recommends ca-certificates curl gnupg ffmpeg sqlite3 rclone caddy

node_major="$(node -v | sed -E 's/^v([0-9]+).*/\1/' || echo 0)"
if [[ "$node_major" -lt 22 ]]; then
  echo "[setup-host] Node.js >= 22 is required for node:sqlite (found: $(node -v 2>/dev/null || echo none))." >&2
  exit 1
fi

if ! id "$SOILY_SERVICE_USER" >/dev/null 2>&1; then
  useradd --system --create-home --home-dir "/home/$SOILY_SERVICE_USER" --shell /usr/sbin/nologin "$SOILY_SERVICE_USER"
fi

install -d -m 0700 -o "$SOILY_SERVICE_USER" -g "$SOILY_SERVICE_USER" "$SOILY_DATA_DIR" "$SOILY_BACKUP_DIR"
install -d -m 0750 -o root -g "$SOILY_SERVICE_USER" "$(dirname "$SOILY_ENV_FILE")"

if [[ ! -f "$SOILY_ENV_FILE" ]]; then
  install -m 0640 -o root -g "$SOILY_SERVICE_USER" "$REPO_ROOT/.env.example" "$SOILY_ENV_FILE"
  echo "[setup-host] Seeded $SOILY_ENV_FILE from .env.example — populate real secrets before starting services!"
fi

render_unit "$SCRIPT_DIR/systemd/soily-backend.service" /etc/systemd/system/soily-backend.service
render_unit "$SCRIPT_DIR/systemd/soily-frontend.service" /etc/systemd/system/soily-frontend.service
render_unit "$SCRIPT_DIR/systemd/soily-backup.service" /etc/systemd/system/soily-backup.service
render_unit "$SCRIPT_DIR/systemd/soily-backup.timer" /etc/systemd/system/soily-backup.timer

install -m 0644 "$SCRIPT_DIR/Caddyfile" /etc/caddy/Caddyfile
install -m 0750 -o root -g "$SOILY_SERVICE_USER" "$SCRIPT_DIR/backup-and-sync.sh" "$SOILY_APP_DIR/deploy/backup-and-sync.sh"

systemctl daemon-reload
echo "[setup-host] Host templates installed. Populate $SOILY_ENV_FILE, build backend & frontend, verify volume encryption on $SOILY_DATA_DIR, then enable services:"
echo "  systemctl enable --now soily-backend soily-frontend soily-backup.timer caddy"
