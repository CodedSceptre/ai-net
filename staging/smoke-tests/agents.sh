#!/usr/bin/env bash
set -euo pipefail
BASE_URL="${STAGING_BACKEND_URL:-http://localhost:3000}"
echo "▶ Agent list: $BASE_URL/api/agents"
HTTP=$(curl -sf -o /tmp/agents.json -w "%{http_code}" "$BASE_URL/api/agents" --max-time 10)
[ "$HTTP" = "200" ] || { echo "FAIL agents: HTTP $HTTP"; exit 1; }
python3 -c "import json,sys; d=json.load(open('/tmp/agents.json')); sys.exit(0 if isinstance(d,(list,dict)) else 1)"
echo "✓ Agent list OK"
