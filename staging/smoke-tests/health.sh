#!/usr/bin/env bash
set -euo pipefail
BASE_URL="${STAGING_BACKEND_URL:-http://localhost:3000}"
echo "▶ Health check: $BASE_URL/health"
HTTP=$(curl -sf -o /tmp/health.json -w "%{http_code}" "$BASE_URL/health" --max-time 10)
[ "$HTTP" = "200" ] || { echo "FAIL health: HTTP $HTTP"; exit 1; }
echo "✓ Health OK"
