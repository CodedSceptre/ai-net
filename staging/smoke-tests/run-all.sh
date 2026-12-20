#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PASS=0; FAIL=0
run_check() {
  local name=$1; local script=$2
  echo ""; echo "━━━ $name ━━━"
  if bash "$script"; then PASS=$((PASS+1)); else FAIL=$((FAIL+1)); fi
}
run_check "Health Check"       "$SCRIPT_DIR/health.sh"
run_check "Agent List"         "$SCRIPT_DIR/agents.sh"
run_check "Task Submission"    "$SCRIPT_DIR/task-submit.sh"
run_check "Wallet Connect"     "$SCRIPT_DIR/wallet-connect.sh"
echo ""
echo "━━━ Results: $PASS passed, $FAIL failed ━━━"
[ "$FAIL" -eq 0 ] || exit 1
