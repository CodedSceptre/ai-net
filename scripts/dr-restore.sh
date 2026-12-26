#!/usr/bin/env bash
# dr-restore.sh — Disaster recovery: restore ai-net SQLite databases from S3
#
# Usage: dr-restore.sh [--env staging|production] [--dry-run] [--backup-date YYYY-MM-DD]
#
# Required env vars (unless overridden by flags):
#   AWS_REGION   — AWS region where the S3 bucket lives  (default: us-east-1)
#   S3_BUCKET    — Override the default bucket name
#
# Exit codes:
#   0  all databases restored successfully
#   1  one or more steps failed

set -euo pipefail

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------
SCRIPT_NAME="$(basename "$0")"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
LOG_DIR="/var/log/ai-net"
LOG_FILE="${LOG_DIR}/dr-restore-${TIMESTAMP}.log"
DATABASES=("tasks.db" "agents.db" "events.db")
SERVICE_NAME="ai-net-backend"

# ---------------------------------------------------------------------------
# Colour helpers (disabled when stdout is not a terminal)
# ---------------------------------------------------------------------------
if [[ -t 1 ]]; then
  GREEN='\033[0;32m'
  YELLOW='\033[1;33m'
  RED='\033[0;31m'
  BOLD='\033[1m'
  RESET='\033[0m'
else
  GREEN='' YELLOW='' RED='' BOLD='' RESET=''
fi

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------
_ensure_log_dir() {
  mkdir -p "${LOG_DIR}" 2>/dev/null || {
    # Fall back to a temp location when /var/log/ai-net is not writable
    LOG_DIR="$(mktemp -d)"
    LOG_FILE="${LOG_DIR}/dr-restore-${TIMESTAMP}.log"
    echo "WARNING: /var/log/ai-net not writable; logging to ${LOG_FILE}" >&2
  }
}

log() {
  local level="$1"; shift
  local msg="$*"
  local ts
  ts="$(date '+%Y-%m-%dT%H:%M:%S')"
  echo -e "${ts} [${level}] ${msg}" | tee -a "${LOG_FILE}"
}

info()    { log "INFO " "${GREEN}${*}${RESET}"; }
warn()    { log "WARN " "${YELLOW}${*}${RESET}"; }
error()   { log "ERROR" "${RED}${*}${RESET}"; }
dryrun()  { log "DRY  " "${YELLOW}[DRY-RUN] ${*}${RESET}"; }
step()    { log "STEP " "${BOLD}${*}${RESET}"; }

# ---------------------------------------------------------------------------
# Defaults
# ---------------------------------------------------------------------------
ENV="production"
DRY_RUN=false
BACKUP_DATE="latest"
AWS_REGION="${AWS_REGION:-us-east-1}"

# ---------------------------------------------------------------------------
# Argument parsing
# ---------------------------------------------------------------------------
usage() {
  cat <<EOF
Usage: ${SCRIPT_NAME} [OPTIONS]

Options:
  --env <staging|production>   Target environment          (default: production)
  --dry-run                    Print actions; do not execute them
  --backup-date <YYYY-MM-DD>   Restore a specific backup date (default: latest)
  -h, --help                   Show this help

Environment variables:
  AWS_REGION   AWS region  (default: us-east-1)
  S3_BUCKET    Override the default bucket name (ai-net-backups-<ENV>)
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env)
      ENV="$2"; shift 2
      ;;
    --dry-run)
      DRY_RUN=true; shift
      ;;
    --backup-date)
      BACKUP_DATE="$2"; shift 2
      ;;
    -h|--help)
      usage; exit 0
      ;;
    *)
      error "Unknown argument: $1"
      usage
      exit 1
      ;;
  esac
done

# ---------------------------------------------------------------------------
# Validate environment argument
# ---------------------------------------------------------------------------
if [[ "${ENV}" != "staging" && "${ENV}" != "production" ]]; then
  error "Invalid --env value '${ENV}'. Must be 'staging' or 'production'."
  exit 1
fi

S3_BUCKET="${S3_BUCKET:-ai-net-backups-${ENV}}"

# ---------------------------------------------------------------------------
# Signal trap — log abrupt exits
# ---------------------------------------------------------------------------
_on_exit() {
  local exit_code=$?
  if [[ ${exit_code} -ne 0 ]]; then
    error "Script exited with code ${exit_code}. Review log: ${LOG_FILE}"
  fi
}
trap '_on_exit' EXIT

_on_signal() {
  error "Interrupted by signal. Partial restore may have occurred. Review log: ${LOG_FILE}"
  exit 1
}
trap '_on_signal' INT TERM

# ---------------------------------------------------------------------------
# Dependency checks
# ---------------------------------------------------------------------------
check_dependencies() {
  step "Checking required dependencies..."
  local missing=()
  for cmd in aws sqlite3 sha256sum; do
    if ! command -v "${cmd}" &>/dev/null; then
      missing+=("${cmd}")
    fi
  done
  if [[ ${#missing[@]} -gt 0 ]]; then
    error "Missing required tools: ${missing[*]}"
    error "Install them before running this script."
    exit 1
  fi
  info "All dependencies present (aws, sqlite3, sha256sum)."
}

# ---------------------------------------------------------------------------
# Resolve latest backup date for a given database
# ---------------------------------------------------------------------------
resolve_backup_date() {
  local db_name="$1"
  local s3_prefix="backups/${ENV}/sqlite/${db_name}/"

  step "Resolving latest backup for ${db_name} in s3://${S3_BUCKET}/${s3_prefix}"

  local latest
  latest="$(aws s3 ls "s3://${S3_BUCKET}/${s3_prefix}" \
              --region "${AWS_REGION}" \
            | awk '{print $2}' \
            | grep -E '[0-9]{4}-[0-9]{2}-[0-9]{2}/' \
            | sort \
            | tail -1 \
            | tr -d '/')"

  if [[ -z "${latest}" ]]; then
    error "No backups found for ${db_name} in s3://${S3_BUCKET}/${s3_prefix}"
    exit 1
  fi

  echo "${latest}"
}

# ---------------------------------------------------------------------------
# Download a file from S3 (or simulate in dry-run)
# ---------------------------------------------------------------------------
s3_download() {
  local s3_uri="$1"
  local dest="$2"

  if [[ "${DRY_RUN}" == "true" ]]; then
    dryrun "aws s3 cp ${s3_uri} ${dest} --region ${AWS_REGION}"
  else
    aws s3 cp "${s3_uri}" "${dest}" --region "${AWS_REGION}"
  fi
}

# ---------------------------------------------------------------------------
# Verify SHA-256 checksum
# ---------------------------------------------------------------------------
verify_checksum() {
  local file="$1"
  local checksum_file="${file}.sha256"

  step "Verifying checksum for ${file}..."

  if [[ "${DRY_RUN}" == "true" ]]; then
    dryrun "sha256sum --check ${checksum_file}"
    return 0
  fi

  if [[ ! -f "${checksum_file}" ]]; then
    error "Checksum file not found: ${checksum_file}"
    exit 1
  fi

  if ! sha256sum --check "${checksum_file}" --status; then
    error "Checksum mismatch for ${file}. Aborting restore."
    exit 1
  fi
  info "Checksum verified OK for $(basename "${file}")."
}

# ---------------------------------------------------------------------------
# Service control helpers
# ---------------------------------------------------------------------------
stop_service() {
  step "Stopping service ${SERVICE_NAME}..."
  if [[ "${DRY_RUN}" == "true" ]]; then
    dryrun "systemctl stop ${SERVICE_NAME}"
  else
    if systemctl is-active --quiet "${SERVICE_NAME}" 2>/dev/null; then
      systemctl stop "${SERVICE_NAME}"
      info "Service ${SERVICE_NAME} stopped."
    else
      warn "Service ${SERVICE_NAME} is not running; proceeding anyway."
    fi
  fi
}

start_service() {
  step "Starting service ${SERVICE_NAME}..."
  if [[ "${DRY_RUN}" == "true" ]]; then
    dryrun "systemctl start ${SERVICE_NAME}"
  else
    systemctl start "${SERVICE_NAME}"
    info "Service ${SERVICE_NAME} started."
  fi
}

# ---------------------------------------------------------------------------
# Restore a single database
# ---------------------------------------------------------------------------
restore_database() {
  local db_name="$1"
  local date_to_restore="$2"
  local db_dir="${DB_BASE_DIR:-/var/lib/ai-net}"
  local db_path="${db_dir}/${db_name}"

  local s3_prefix="backups/${ENV}/sqlite/${db_name}/${date_to_restore}"
  local s3_db_uri="s3://${S3_BUCKET}/${s3_prefix}/${db_name}"
  local s3_sha_uri="s3://${S3_BUCKET}/${s3_prefix}/${db_name}.sha256"

  local tmp_dir
  tmp_dir="$(mktemp -d)"
  local tmp_db="${tmp_dir}/${db_name}"
  local tmp_sha="${tmp_dir}/${db_name}.sha256"

  step "=== Restoring ${db_name} from ${date_to_restore} ==="

  # 1. Download backup
  info "Downloading backup from ${s3_db_uri}..."
  s3_download "${s3_db_uri}" "${tmp_db}"

  # 2. Download checksum
  info "Downloading checksum from ${s3_sha_uri}..."
  s3_download "${s3_sha_uri}" "${tmp_sha}"

  # 3. Verify checksum
  verify_checksum "${tmp_db}"

  # 4. Back up current database
  if [[ -f "${db_path}" ]]; then
    local backup_path="${db_path}.bak.${TIMESTAMP}"
    step "Backing up current ${db_name} to ${backup_path}..."
    if [[ "${DRY_RUN}" == "true" ]]; then
      dryrun "cp ${db_path} ${backup_path}"
    else
      cp "${db_path}" "${backup_path}"
      info "Current database backed up to ${backup_path}."
    fi
  else
    warn "No existing ${db_path} found; skipping pre-restore backup."
  fi

  # 5. Place restored file
  step "Placing restored ${db_name} at ${db_path}..."
  if [[ "${DRY_RUN}" == "true" ]]; then
    dryrun "mv ${tmp_db} ${db_path}"
  else
    mkdir -p "${db_dir}"
    mv "${tmp_db}" "${db_path}"
    info "${db_name} restored successfully."
  fi

  # 6. Clean up temp dir
  rm -rf "${tmp_dir}"
}

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
main() {
  _ensure_log_dir

  info "=============================================="
  info " ai-net Disaster Recovery -- Restore Script"
  info "=============================================="
  info "Environment : ${ENV}"
  info "S3 Bucket   : ${S3_BUCKET}"
  info "AWS Region  : ${AWS_REGION}"
  info "Backup Date : ${BACKUP_DATE}"
  info "Dry Run     : ${DRY_RUN}"
  info "Log File    : ${LOG_FILE}"
  info "----------------------------------------------"

  if [[ "${DRY_RUN}" == "true" ]]; then
    warn "DRY-RUN MODE: no changes will be made to the filesystem or services."
  fi

  check_dependencies

  # Resolve backup dates per DB
  declare -A RESOLVED_DATES
  for db in "${DATABASES[@]}"; do
    if [[ "${BACKUP_DATE}" == "latest" ]]; then
      RESOLVED_DATES["${db}"]="$(resolve_backup_date "${db}")"
    else
      RESOLVED_DATES["${db}"]="${BACKUP_DATE}"
    fi
    info "Will restore ${db} from date: ${RESOLVED_DATES[${db}]}"
  done

  # Stop the service once before all restores
  stop_service

  local failed=0
  for db in "${DATABASES[@]}"; do
    if ! restore_database "${db}" "${RESOLVED_DATES[${db}]}"; then
      error "Failed to restore ${db}."
      failed=1
    fi
  done

  # Restart service regardless of partial failures (best-effort)
  start_service

  if [[ ${failed} -ne 0 ]]; then
    error "One or more databases failed to restore. Review log: ${LOG_FILE}"
    exit 1
  fi

  info "=============================================="
  info " All databases restored successfully."
  info " Run dr-verify.sh --env ${ENV} to validate."
  info "=============================================="
}

main "$@"
