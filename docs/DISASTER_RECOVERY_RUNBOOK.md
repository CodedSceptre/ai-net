# Disaster Recovery Runbook

This runbook covers the procedures for recovering the ai-net backend from data-loss events, infrastructure failures, and degraded upstream dependencies. It is maintained alongside the automated recovery scripts in `scripts/` and the chaos engineering findings from `.github/workflows/chaos-tests.yml`.

---

## 1. Scope

| Component | Databases | Recovery scripts |
|-----------|-----------|-----------------|
| Task coordinator | `tasks.db` | `scripts/dr-restore.sh`, `scripts/dr-verify.sh` |
| Agent registry | `agents.db` | `scripts/dr-restore.sh`, `scripts/dr-verify.sh` |
| Event store | `events.db` | `scripts/dr-restore.sh`, `scripts/dr-verify.sh` |

---

## 2. Severity Classification

| Severity | Condition | Target RTO | Target RPO |
|----------|-----------|------------|------------|
| P1 — Critical | All three databases unreadable or corrupt | 1 hour | 1 hour |
| P2 — High | One database unreadable; others healthy | 2 hours | 1 hour |
| P3 — Degraded | Upstream dependency (Stellar RPC, Venice AI) unavailable | Circuit breaker auto-recovers | N/A |
| P4 — Minor | Single node failure; task retried automatically | Auto | N/A |

---

## 3. Prerequisites

Install these tools on the recovery host before running any script:

```bash
# AWS CLI (for S3 backup access)
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o awscliv2.zip
unzip awscliv2.zip && sudo ./aws/install

# SQLite3
sudo apt-get install -y sqlite3

# jq (used in dr-verify.sh for JSON output)
sudo apt-get install -y jq
```

Export required environment variables:

```bash
export AWS_ACCESS_KEY_ID=<your-key>
export AWS_SECRET_ACCESS_KEY=<your-secret>
export AWS_REGION=us-east-1          # or your region
# Optional — override the default bucket name
export S3_BUCKET=ai-net-backups-production
```

---

## 4. Automated Recovery Scripts

### 4.1 `scripts/dr-restore.sh` — Restore from S3 backup

Restores all three SQLite databases from the latest (or a specified) S3 backup.

**Full restore (latest backup, production):**
```bash
./scripts/dr-restore.sh --env production
```

**Dry-run — print every action without executing:**
```bash
./scripts/dr-restore.sh --env production --dry-run
```

**Restore staging from latest backup:**
```bash
./scripts/dr-restore.sh --env staging
```

**Restore a specific date:**
```bash
./scripts/dr-restore.sh --env production --backup-date 2026-01-15
```

The script:
1. Locates the latest backup in `s3://ai-net-backups-<env>/backups/<env>/sqlite/<db>/`
2. Downloads each database file and verifies its SHA-256 checksum
3. Stops the backend service, backs up the current database, then restores
4. Restarts the service
5. Logs every action to `/var/log/ai-net/dr-restore-<timestamp>.log`

Exit code `0` means all three databases were restored successfully. Any non-zero exit code means at least one restore failed — check the log for details.

### 4.2 `scripts/dr-verify.sh` — Post-restore integrity checks

Runs schema and row-count checks on all three restored databases.

**Verify production after restore:**
```bash
./scripts/dr-verify.sh --env production
```

**Dry-run:**
```bash
./scripts/dr-verify.sh --env staging --dry-run
```

The script checks each database for:
- Required tables exist (`tasks`, `task_steps`, `agents`, `agent_capabilities`, `events`, `event_projections`)
- Key tables contain at least one row
- `PRAGMA integrity_check` returns `ok`
- Expected indexes are present

Prints a PASS/FAIL summary per check. Exit code `0` only when all checks pass.

### 4.3 Typical recovery sequence

```bash
# 1. Assess — dry-run first to preview what will happen
./scripts/dr-restore.sh --env production --dry-run

# 2. Restore from latest backup
./scripts/dr-restore.sh --env production

# 3. Verify integrity
./scripts/dr-verify.sh --env production

# 4. If verification passes, restart the backend service manually
#    (or rely on the restart performed by dr-restore.sh)
systemctl restart ai-net-backend

# 5. Tail logs and confirm health endpoint returns 200
curl https://api.ai-net.epta-node.io/health
```

### 4.4 Log file locations

| Log | Path |
|-----|------|
| Restore log | `/var/log/ai-net/dr-restore-<timestamp>.log` |
| Verify log | `/var/log/ai-net/dr-verify-<timestamp>.log` |
| Backend application log | `/var/log/ai-net/backend.log` |

---

## 5. Manual Recovery Procedures

### 5.1 Stellar RPC unavailable

**Symptoms:** Health endpoint returns `stellar_rpc: degraded`. Task submissions succeed (queued) but no Stellar transactions are processed.

**Automatic behaviour:** The circuit breaker trips after repeated failures and prevents cascading RPC calls. Tasks remain queued.

**Recovery steps:**
1. Confirm the Stellar Horizon/Soroban RPC endpoint is reachable: `curl https://soroban-testnet.stellar.org`
2. If the RPC is a third-party provider, check their status page.
3. Once the RPC recovers the circuit breaker resets automatically on the next health probe cycle (default: 60 s).
4. Monitor queued tasks — they will drain automatically.

**If RPC does not recover within 1 hour:** Switch to the backup RPC endpoint by updating `STELLAR_RPC_URL` in the environment and restarting the service.

### 5.2 Venice AI returning 503

**Symptoms:** Health endpoint returns `venice_ai: degraded`. Agent tasks are queued but LLM calls are not being dispatched.

**Automatic behaviour:** The Venice AI client applies exponential back-off on 503 responses and trips the circuit breaker after the configured failure threshold (default: 5 consecutive failures).

**Recovery steps:**
1. Check the Venice AI status page.
2. Inspect backend logs for `UpstreamUnavailableError` entries.
3. The circuit breaker auto-resets once Venice AI returns healthy responses.
4. If the outage is prolonged, tasks in `queued` state will retry automatically when the circuit breaker closes.

### 5.3 SQLite database locked

**Symptoms:** `SQLITE_BUSY` or `SQLITE_LOCKED` errors in backend logs. Health endpoint returns `storage: degraded`.

**Automatic behaviour:** The backend retries locked writes with exponential back-off. Events are buffered in memory during the lock window and flushed once the lock is released.

**Recovery steps:**
1. Identify the competing process holding the lock: `fuser tasks.db agents.db events.db`
2. If a stale process is holding the lock, terminate it: `kill <pid>`
3. The backend will automatically flush buffered events once the lock is released.
4. If the database is corrupt (not just locked): proceed to §4 (automated restore).

### 5.4 Complete database loss

If all three databases are lost or irrecoverably corrupt:

```bash
# Stop the service first
systemctl stop ai-net-backend

# Full restore from latest backup
./scripts/dr-restore.sh --env production

# Verify integrity
./scripts/dr-verify.sh --env production

# Restart
systemctl start ai-net-backend
```

---

## 6. Chaos Engineering Findings

The `.github/workflows/chaos-tests.yml` workflow runs three chaos scenarios automatically every Sunday at 04:00 UTC, and can be triggered on-demand.

### 6.1 Scenarios tested

| Scenario | What is injected | Expected degraded behaviour |
|----------|------------------|-----------------------------|
| `stellar-rpc-timeout` | Stellar RPC timeout set to 1 ms | Circuit breaker trips; health reports `stellar_rpc=degraded`; task API still accepts requests |
| `venice-503` | Venice AI base URL returns 503 on every call | Circuit breaker opens after failure threshold; health reports `venice_ai=degraded`; tasks queued, not dropped |
| `database-locked` | Exclusive SQLite lock held for 10 s | SQLITE_BUSY retries applied; health reports `storage=degraded`; no events lost after lock release |

### 6.2 Interpreting results

Chaos test artifacts are uploaded to GitHub Actions for 30 days per run. Each artifact contains:
- `run.log` — full chaostoolkit stdout/stderr
- `meta.txt` — scenario name, timestamp, run ID

A scenario is **passing** when:
1. The steady-state hypothesis holds before injection (system is healthy)
2. All method probes confirm graceful degradation during injection
3. All rollbacks complete without error

A scenario is **failing** when any deviation from the above is observed — indicating the circuit breaker, retry logic, or health reporting is not working as designed.

### 6.3 Triggering a manual chaos run

```bash
# Run all three scenarios
gh workflow run chaos-tests.yml

# Run a single scenario
gh workflow run chaos-tests.yml -f scenario=stellar-rpc-timeout
gh workflow run chaos-tests.yml -f scenario=venice-503
gh workflow run chaos-tests.yml -f scenario=database-locked
```

### 6.4 Acting on chaos findings

| Finding | Action |
|---------|--------|
| Circuit breaker does not trip | Review `backend/src/venice/circuitBreaker.ts` failure threshold config |
| Health endpoint does not reflect degraded state | Review `backend/src/api/routes/health.ts` dependency checks |
| Tasks dropped during upstream outage | Review queue durability in `backend/src/queue/jobStore.ts` |
| Events lost during DB lock | Review write retry logic in `backend/src/events/eventStore.ts` |

---

## 7. Escalation

| Condition | Contact |
|-----------|---------|
| P1 — All databases unrecoverable | On-call engineer + engineering lead |
| P2 — Single DB unrecoverable, restore fails | On-call engineer |
| Chaos finding indicates circuit breaker not working | File a GitHub issue tagged `bug` + `resilience` |
| Stellar network incident | Monitor https://status.stellar.org |
| Venice AI incident | Contact Venice AI support |
