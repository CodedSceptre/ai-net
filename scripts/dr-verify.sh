#!/usr/bin/env bash
# dr-verify.sh — Post-restore verification for ai-net SQLite databases
#
# Usage: dr-verify.sh [--env staging|production] [--dry-run]
#
# Performs:
#   1. Schema check    — expected tables are present
#   2. Row-count check — key tables have at least one row
#   3. Integrity check — SQLite PRAGMA integrity_check
#   4. Index check     — expected indexes are present
#
# Exit codes:
#   0  all checks passed
#   1  one or more checks failed

set -euo pipefail

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------
SCRIPT_NAME="$(basename "$0")"
DB_BASE_DIR="${DB_BASE_DIR:-/var/lib/ai-net}"

# ---------------------------------------------------------------------------
# Colour helpers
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
# Defaults
# ---------------------------------------------------------------------------
ENV="production"
DRY_RUN=false

# ---------------------------------------------------------------------------
# Argument parsing
# ---------------------------------------------------------------------------
usage() {
  cat <<EOF
Usage: ${SCRIPT_NAME} [OPTIONS]

Options:
  --env <staging|production>   Target environment  (default: production)
  --dry-run                    Print checks; do not execute them
  -h, --help                   Show this help

Environment variables:
  DB_BASE_DIR   Directory containing the SQLite database files
                (default: /var/lib/ai-net)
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
    -h|--help)
      usage; exit 0
      ;;
    *)
      echo "ERROR: Unknown argument: $1" >&2
      usage
      exit 1
      ;;
  esac
done

if [[ "${ENV}" != "staging" && "${ENV}" != "production" ]]; then
  echo "ERROR: Invalid --env value '${ENV}'. Must be 'staging' or 'production'." >&2
  exit 1
fi

# ---------------------------------------------------------------------------
# Schema definitions
# ---------------------------------------------------------------------------

# Expected tables per database (space-separated)
declare -A EXPECTED_TABLES
EXPECTED_TABLES["tasks.db"]="tasks task_steps"
EXPECTED_TABLES["agents.db"]="agents agent_capabilities"
EXPECTED_TABLES["events.db"]="events event_projections"

# Expected indexes per database (space-separated)
declare -A EXPECTED_INDEXES
EXPECTED_INDEXES["tasks.db"]="idx_tasks_status idx_task_steps_task_id"
EXPECTED_INDEXES["agents.db"]="idx_agents_wallet idx_agent_capabilities_agent_id"
EXPECTED_INDEXES["events.db"]="idx_events_created_at idx_event_projections_event_id"

# Tables that must have > 0 rows (space-separated)
declare -A ROW_COUNT_TABLES
ROW_COUNT_TABLES["tasks.db"]="tasks"
ROW_COUNT_TABLES["agents.db"]="agents"
ROW_COUNT_TABLES["events.db"]="events"

# ---------------------------------------------------------------------------
# Result tracking
# ---------------------------------------------------------------------------
PASS_COUNT=0
FAIL_COUNT=0
REPORT_LINES=()

record_pass() {
  local label="$1"
  PASS_COUNT=$(( PASS_COUNT + 1 ))
  REPORT_LINES+=("  ${GREEN}PASS${RESET}  ${label}")
}

record_fail() {
  local label="$1"
  local reason="${2:-}"
  FAIL_COUNT=$(( FAIL_COUNT + 1 ))
  local line="  ${RED}FAIL${RESET}  ${label}"
  [[ -n "${reason}" ]] && line+=" -- ${reason}"
  REPORT_LINES+=("${line}")
}

record_skip() {
  local label="$1"
  REPORT_LINES+=("  ${YELLOW}SKIP${RESET}  ${label} [dry-run]")
}

# ---------------------------------------------------------------------------
# SQLite query helper
# ---------------------------------------------------------------------------
sqlite_query() {
  local db_path="$1"
  local query="$2"
  sqlite3 -separator '|' "${db_path}" "${query}" 2>&1
}

# ---------------------------------------------------------------------------
# Check helpers
# ---------------------------------------------------------------------------

# 1. Schema: verify that every expected table exists
check_tables() {
  local db_name="$1"
  local db_path="${DB_BASE_DIR}/${db_name}"

  read -ra tables <<< "${EXPECTED_TABLES[${db_name}]}"
  for table in "${tables[@]}"; do
    local label="${db_name} -> table '${table}' exists"
    if [[ "${DRY_RUN}" == "true" ]]; then
      record_skip "${label}"
      continue
    fi

    local result
    result="$(sqlite_query "${db_path}" \
      "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='${table}';")"

    if [[ "${result}" == "1" ]]; then
      record_pass "${label}"
    else
      record_fail "${label}" "table not found in schema"
    fi
  done
}

# 2. Row-count: key tables must have at least one row
check_row_counts() {
  local db_name="$1"
  local db_path="${DB_BASE_DIR}/${db_name}"

  read -ra tables <<< "${ROW_COUNT_TABLES[${db_name}]}"
  for table in "${tables[@]}"; do
    local label="${db_name} -> table '${table}' has rows"
    if [[ "${DRY_RUN}" == "true" ]]; then
      record_skip "${label}"
      continue
    fi

    local count
    count="$(sqlite_query "${db_path}" "SELECT COUNT(*) FROM \"${table}\";")"

    if [[ "${count}" =~ ^[0-9]+$ ]] && [[ "${count}" -gt 0 ]]; then
      record_pass "${label} (${count} rows)"
    else
      record_fail "${label}" "0 rows -- database may be empty or corrupted"
    fi
  done
}

# 3. Integrity check via PRAGMA
check_integrity() {
  local db_name="$1"
  local db_path="${DB_BASE_DIR}/${db_name}"
  local label="${db_name} -> PRAGMA integrity_check"

  if [[ "${DRY_RUN}" == "true" ]]; then
    record_skip "${label}"
    return
  fi

  local result
  result="$(sqlite_query "${db_path}" "PRAGMA integrity_check;")"

  if [[ "${result}" == "ok" ]]; then
    record_pass "${label}"
  else
    record_fail "${label}" "integrity_check returned: ${result}"
  fi
}

# 4. Index check: verify expected indexes exist
check_indexes() {
  local db_name="$1"
  local db_path="${DB_BASE_DIR}/${db_name}"

  read -ra indexes <<< "${EXPECTED_INDEXES[${db_name}]}"
  for idx in "${indexes[@]}"; do
    local label="${db_name} -> index '${idx}' exists"
    if [[ "${DRY_RUN}" == "true" ]]; then
      record_skip "${label}"
      continue
    fi

    local result
    result="$(sqlite_query "${db_path}" \
      "SELECT COUNT(*) FROM sqlite_master WHERE type='index' AND name='${idx}';")"

    if [[ "${result}" == "1" ]]; then
      record_pass "${label}"
    else
      record_fail "${label}" "index not found"
    fi
  done
}

# ---------------------------------------------------------------------------
# Per-database orchestration
# ---------------------------------------------------------------------------
verify_database() {
  local db_name="$1"
  local db_path="${DB_BASE_DIR}/${db_name}"

  echo -e "\n${BOLD}--- Verifying ${db_name} (${db_path}) ---${RESET}"

  if [[ "${DRY_RUN}" == "false" ]] && [[ ! -f "${db_path}" ]]; then
    record_fail "${db_name} -> file exists at ${db_path}" "file not found"
    return
  fi

  record_pass "${db_name} -> file exists at ${db_path}"

  check_tables      "${db_name}"
  check_row_counts  "${db_name}"
  check_integrity   "${db_name}"
  check_indexes     "${db_name}"
}

# ---------------------------------------------------------------------------
# Dependency check
# ---------------------------------------------------------------------------
check_dependencies() {
  if ! command -v sqlite3 &>/dev/null; then
    echo "ERROR: sqlite3 is required but not installed." >&2
    exit 1
  fi
}

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
main() {
  echo -e "${BOLD}=============================================="
  echo -e " ai-net Disaster Recovery -- Verify Script"
  echo -e "==============================================${RESET}"
  echo -e "Environment : ${ENV}"
  echo -e "DB Base Dir : ${DB_BASE_DIR}"
  echo -e "Dry Run     : ${DRY_RUN}"
  echo -e "----------------------------------------------"

  if [[ "${DRY_RUN}" == "true" ]]; then
    echo -e "${YELLOW}DRY-RUN MODE: checks will be printed but not executed.${RESET}"
  fi

  check_dependencies

  for db in "tasks.db" "agents.db" "events.db"; do
    verify_database "${db}"
  done

  # ---------------------------------------------------------------------------
  # Summary report
  # ---------------------------------------------------------------------------
  echo -e "\n${BOLD}=============================================="
  echo -e " Verification Summary"
  echo -e "==============================================${RESET}"
  for line in "${REPORT_LINES[@]}"; do
    echo -e "${line}"
  done

  local total=$(( PASS_COUNT + FAIL_COUNT ))
  echo -e "\n${BOLD}Result: ${PASS_COUNT}/${total} checks passed${RESET}"

  if [[ ${FAIL_COUNT} -gt 0 ]]; then
    echo -e "${RED}OVERALL: FAIL -- ${FAIL_COUNT} check(s) did not pass.${RESET}"
    exit 1
  else
    echo -e "${GREEN}OVERALL: PASS -- all checks succeeded.${RESET}"
    exit 0
  fi
}

main "$@"
