#!/usr/bin/env bash
set -euo pipefail
BASE_URL="${STAGING_BACKEND_URL:-http://localhost:3000}"
echo "▶ Task submission (mock): $BASE_URL/api/tasks"
PAYLOAD='{"agentId":"smoke-test-agent","prompt":"ping","mock":true}'
HTTP=$(curl -sf -o /tmp/task.json -w "%{http_code}" -X POST \
  -H "Content-Type: application/json" \
  -d "$PAYLOAD" \
  "$BASE_URL/api/tasks" --max-time 15 || echo "000")
# Accept 200, 201, 202, or 422 (validation error is fine — service is up)
if [[ "$HTTP" =~ ^(200|201|202|422)$ ]]; then
  echo "✓ Task submission OK (HTTP $HTTP)"
else
  echo "FAIL task-submit: HTTP $HTTP"
  cat /tmp/task.json || true
  exit 1
fi
