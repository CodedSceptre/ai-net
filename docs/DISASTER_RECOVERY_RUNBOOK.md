# Disaster Recovery Runbook — ai-net

This runbook covers the procedures for recovering the ai-net platform after data loss, database corruption, or infrastructure failure. It applies to both the **staging** and **production** environments.

---

## Table of Contents

1. [Overview](#overview)
2. [Architecture Summary](#architecture-summary)
3. [Backup Strategy](#backup-strategy)
4. [Incident Severity Levels](#incident-severity-levels)
5. [Recovery Procedures — Manual](#recovery-procedures--manual)
6. [Automated Recovery Scripts](#automated-recovery-scripts)
7. [Post-Recovery Validation](#post-recovery-validation)
8. [Escalation Contacts](#escalation-contacts)
9. [Chaos Engineering Reference](#chaos-engineering-reference)

---

## Overview

ai-net uses three SQLite databases served by the backend coordinator:

| Database    | Contents                              |
|-------------|---------------------------------------|
| `tasks.db`  | Task records and execution steps      |
| `agents.db` | Agent registry and capabilities       |
| `events.db` | Event log and projection snapshots    |

Nightly backups are uploaded to Amazon S3 as compressed SQLite snapshots with SHA-256 checksums. The S3 bucket naming convention is `ai-net-backups-<ENV>` (e.g. `ai-net-backups-production`).

**Recovery Time Objective (RTO):** ≤ 2 hours  
**Recovery Point Objective (RPO):** ≤ 24 hours (nightly backup cycle)

---

## Architecture Summary

```
┌──────────────────────────────────────────────────┐
│                  ai-net Backend                  │
│  ┌────────────┐  ┌────────────┐  ┌────────────┐  │
│  │  tasks.db  │  │  agents.db │  │  events.db │  │
│  └─────┬──────┘  └─────┬──────┘  └─────┬──────┘  │
│        │               │               │          │
│        └───────────────┴───────────────┘          │
│                        │  nightly backup           │
└────────────────────────┼──────────────────────────┘
                         ▼
              ┌─────────────────────┐
              │  S3: ai-net-backups │
              │  -staging / -prod   │
              └─────────────────────┘
```

---

## Backup Strategy

Backups are stored at the following S3 path pattern:

```
s3://ai-net-backups-<ENV>/backups/<ENV>/sqlite/<DB_NAME>/<YYYY-MM-DD>/<DB_NAME>
s3://ai-net-backups-<ENV>/backups/<ENV>/sqlite/<DB_NAME>/<YYYY-MM-DD>/<DB_NAME>.sha256
```

Retention: 30 daily snapshots, 12 monthly snapshots.

---

## Incident Severity Levels

| Level | Description                                | Response SLA |
|-------|--------------------------------------------|--------------|
| P1    | Full data loss, service completely down    | 30 minutes   |
| P2    | Partial data corruption, degraded service  | 2 hours      |
| P3    | Individual table corruption, service up    | 8 hours      |

---

## Recovery Procedures — Manual

Use these steps when the automated scripts cannot run (e.g. the host is unreachable and you are restoring to a fresh instance).

### 1. Identify the latest backup

```bash
aws s3 ls s3://ai-net-backups-production/backups/production/sqlite/tasks.db/ \
  --region us-east-1 | sort | tail -5
```

### 2. Download and verify a single database

```bash
DATE="2026-01-15"
DB="tasks.db"
ENV="production"
BUCKET="ai-net-backups-${ENV}"

aws s3 cp "s3://${BUCKET}/backups/${ENV}/sqlite/${DB}/${DATE}/${DB}" /tmp/${DB}
aws s3 cp "s3://${BUCKET}/backups/${ENV}/sqlite/${DB}/${DATE}/${DB}.sha256" /tmp/${DB}.sha256

sha256sum --check /tmp/${DB}.sha256
```

### 3. Stop the backend service

```bash
sudo systemctl stop ai-net-backend
```

### 4. Replace the database file

```bash
sudo cp /var/lib/ai-net/${DB} /var/lib/ai-net/${DB}.bak.$(date +%Y%m%d_%H%M%S)
sudo mv /tmp/${DB} /var/lib/ai-net/${DB}
```

### 5. Restart and verify

```bash
sudo systemctl start ai-net-backend
sqlite3 /var/lib/ai-net/tasks.db "PRAGMA integrity_check;"
```

Repeat steps 2–5 for `agents.db` and `events.db`.

---

## Automated Recovery Scripts

The scripts in `scripts/` automate the full restore and verification workflow. They wrap all manual steps, add dry-run capability, produce coloured output, and write a timestamped log to `/var/log/ai-net/`.

### Prerequisites

Ensure the following tools are installed on the recovery host:

| Tool        | Purpose                                  | Install                     |
|-------------|------------------------------------------|-----------------------------|
| `aws` CLI   | Download backups from S3                 | `pip install awscli`        |
| `sqlite3`   | Schema and integrity verification        | `apt install sqlite3`       |
| `sha256sum` | Checksum verification (GNU coreutils)    | included in most Linux distros |
| `jq`        | JSON parsing (optional, for log review)  | `apt install jq`            |

AWS credentials must be available via environment variables (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`) or an IAM instance profile with `s3:GetObject` and `s3:ListBucket` permissions on the backup bucket.

### Script: `dr-restore.sh`

Restores all three SQLite databases from S3.

**Full production restore (latest backup):**

```bash
./scripts/dr-restore.sh --env production
```

**Dry-run on staging — preview every step without executing:**

```bash
./scripts/dr-restore.sh --env staging --dry-run
```

**Restore a specific backup date:**

```bash
./scripts/dr-restore.sh --env production --backup-date 2026-01-15
```

**Override the S3 bucket and AWS region:**

```bash
S3_BUCKET=my-custom-bucket AWS_REGION=eu-west-1 \
  ./scripts/dr-restore.sh --env production
```

**Override the database directory (useful for testing):**

```bash
DB_BASE_DIR=/tmp/test-restore ./scripts/dr-restore.sh --env staging --dry-run
```

#### What the script does

1. Validates arguments and checks for required tools (`aws`, `sqlite3`, `sha256sum`).
2. For each database (`tasks.db`, `agents.db`, `events.db`):
   - Resolves the latest backup date from S3 (or uses `--backup-date`).
   - Downloads the database file and its `.sha256` checksum from S3.
   - Verifies the SHA-256 checksum; aborts if the checksum does not match.
   - Creates a timestamped `.bak` copy of the current database.
   - Moves the restored file into place.
3. Stops `ai-net-backend` before the first restore and starts it after the last.
4. Writes a full log to `/var/log/ai-net/dr-restore-<TIMESTAMP>.log`.

### Script: `dr-verify.sh`

Runs post-restore schema and data-integrity checks against all three databases.

**Verify after a production restore:**

```bash
./scripts/dr-verify.sh --env production
```

**Dry-run — print the checks that would run:**

```bash
./scripts/dr-verify.sh --env staging --dry-run
```

**Verify a non-standard database directory:**

```bash
DB_BASE_DIR=/tmp/test-restore ./scripts/dr-verify.sh --env staging
```

#### Checks performed

| Check            | Details                                                           |
|------------------|-------------------------------------------------------------------|
| File exists      | The database file is present at the expected path                |
| Schema tables    | `tasks`, `task_steps`, `agents`, `agent_capabilities`, `events`, `event_projections` |
| Row counts       | `tasks`, `agents`, `events` each have at least one row           |
| PRAGMA integrity | `PRAGMA integrity_check` returns `ok`                            |
| Indexes          | All expected performance indexes are present                     |

The script prints a PASS/FAIL line per check and exits with code `0` only if every check passes.

### Full recovery workflow

```bash
# 1. Restore all databases from the latest S3 backup
./scripts/dr-restore.sh --env production

# 2. Verify the restored databases are healthy
./scripts/dr-verify.sh --env production

# 3. If verification passes, monitor the backend service
sudo journalctl -u ai-net-backend -f
```

### If the restore fails

1. **Checksum mismatch** — the backup file on S3 may be corrupted. Try the previous day's backup with `--backup-date`:
   ```bash
   ./scripts/dr-restore.sh --env production --backup-date 2026-01-14
   ```
2. **S3 access denied** — verify IAM credentials and that the host can reach S3:
   ```bash
   aws s3 ls s3://ai-net-backups-production/ --region us-east-1
   ```
3. **Service fails to restart** — the restored database may have a schema mismatch. Check the backend logs and consider running pending migrations:
   ```bash
   sudo journalctl -u ai-net-backend -n 100
   cd backend && npm run db:migrate
   ```
4. **Verification FAIL on row counts** — the backup predates data that was written after the last nightly snapshot. This is an RPO gap; escalate per the [Escalation Contacts](#escalation-contacts) section.

### Log file locations

| Script           | Log path                                            |
|------------------|-----------------------------------------------------|
| `dr-restore.sh`  | `/var/log/ai-net/dr-restore-<YYYYMMDD_HHMMSS>.log` |

Logs capture every step, including dry-run previews. If `/var/log/ai-net/` is not writable the scripts fall back to a temporary directory and print the fallback path at startup.

---

## Post-Recovery Validation

After both scripts exit with code `0`, perform these additional checks before declaring recovery complete:

1. **API smoke test:**
   ```bash
   curl -sf https://api.ai-net.app/health | jq .
   ```
2. **Check the most recent task in the UI** — confirm it matches pre-incident records.
3. **Review backend error rate** in Grafana (dashboard: `backend/grafana/ai-net-dashboard.json`) for at least 10 minutes.
4. **Notify stakeholders** that recovery is complete and state the new RPO gap (time from last backup to incident).

---

## Escalation Contacts

| Role              | Contact                     | When to escalate                     |
|-------------------|-----------------------------|--------------------------------------|
| On-call engineer  | PagerDuty rotation          | Any P1/P2 incident                   |
| Database lead     | See `CODEOWNERS`            | Schema mismatch, migration failures  |
| Infrastructure    | See `CODEOWNERS`            | S3 access issues, IAM problems       |
| Security          | `security@ai-net.app`       | Evidence of data exfiltration        |

---

## Chaos Engineering Reference

Chaos test results are recorded as artifacts in the GitHub Actions workflow at `.github/workflows/chaos-tests.yml`. Reviewing past chaos run artifacts gives failure-mode baselines (blast radius, actual RTO, service recovery order) that informed the design of these scripts.

To view the latest chaos test report:
1. Navigate to **Actions → chaos-tests** in the repository.
2. Open the most recent successful run.
3. Download the `chaos-report` artifact.

Findings from chaos testing that directly shaped these scripts:
- Stopping the service before file replacement prevents SQLite WAL corruption on Linux ext4 volumes.
- SHA-256 checksum verification catches multi-bit S3 transfer errors that `aws s3 cp` itself does not detect.
- Restoring `tasks.db` last minimises the window where the coordinator holds a stale task state.
