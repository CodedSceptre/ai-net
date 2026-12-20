# Security Hardening — Coordinator Keypair Rotation

## Overview

The Stellar coordinator keypair signs escrow-release payments for completed
task nodes. It used to be set once at deploy time and never rotated, which
made it a long-lived credential: any leak of the deploy-time secret would stay
exploitable until a manual redeploy.

Rotation is now automated:

- **Generator** — `.github/workflows/rotate-stellar-coordinator-key.yml`
  (monthly schedule plus manual `workflow_dispatch`).
- **Rotation script** — `backend/scripts/rotate-coordinator-key.js`
  (generate keypair → fund via Friendbot → write secret).
- **Backend consumer** — `backend/src/config/secrets.ts`, invoked at startup by
  the payment wiring (`backend/src/payment/index.ts`).
- **Grace handling** — the outgoing keypair stays valid for 24 h after each
  rotation so in-flight transactions settle.

## Secret payload

The AWS Secrets Manager secret referenced by `AWS_SECRETS_MANAGER_ARN` holds a
JSON document:

```json
{
  "secretKey": "S…",          // active coordinator secret key
  "publicKey": "G…",
  "previousSecretKey": "S…",  // key replaced by the latest rotation
  "previousPublicKey": "G…",
  "rotatedAt": "2026-02-01T04:00:00.000Z",
  "network": "testnet",
  "graceHours": 24
}
```

A plain-text secret is also accepted (treated as a bare secret key), so
secrets created before rotation automation continue to work.

## Backend read path

1. On startup the payment wiring calls `hydrateCoordinatorSecrets()`, which
   issues a single `GetSecretValue` call against `AWS_SECRETS_MANAGER_ARN`
   (`AWS_REGION`, optionally `AWS_SECRETS_MANAGER_ENDPOINT` for LocalStack).
2. Signing candidates are resolved per release call, in order:
   `activeCoordinatorSecret()` first, then `previousCoordinatorSecret()` while
   `rotatedAt + COORDINATOR_ROTATION_GRACE_HOURS` (default **24 h**) is still
   in the future, and finally the `STELLAR_COORDINATOR_SECRET` environment
   fallback.
3. Every AWS failure is logged and swallowed: the backend boots with the env
   fallback rather than crash-looping during a Secrets Manager outage. Secret
   values never appear in logs (`backend/src/utils/logger.ts` redacts
   `S…`/`G…` patterns and `secret*` keys).

Relevant environment variables:

| Variable                            | Purpose                                          |
|-------------------------------------|--------------------------------------------------|
| `AWS_SECRETS_MANAGER_ARN`           | ARN of the coordinator secret; enables AWS reads |
| `AWS_REGION`                        | Secrets Manager region (default `us-east-1`)     |
| `AWS_SECRETS_MANAGER_ENDPOINT`      | Endpoint override (LocalStack)                   |
| `COORDINATOR_ROTATION_GRACE_HOURS`  | Grace window for the outgoing key (default `24`) |
| `STELLAR_COORDINATOR_SECRET`        | Non-AWS fallback signing key                     |

## Rotation procedure (automated)

The workflow runs on the first day of every month at 04:00 UTC and can be
triggered manually from *Actions → Rotate Stellar coordinator key → Run
workflow* (inputs: `network`, `grace_hours`).

Steps executed by the workflow:

1. Verify `AWS_ROTATION_ROLE_ARN` and `AWS_SECRETS_MANAGER_ARN` secrets exist;
   otherwise exit with a notice (so fork PR runs stay green).
2. Assume the rotation role through GitHub OIDC
   (`aws-actions/configure-aws-credentials`) — no static AWS keys are stored
   in the repository.
3. `npm ci` in `backend/`, then run `scripts/rotate-coordinator-key.js`, which:
   - generates a fresh keypair (`Keypair.random()`),
   - funds the public key via Friendbot (testnet/futurenet only; retries with
     backoff),
   - reads the existing secret to capture the outgoing key,
   - writes the payload above with `PutSecretValueCommand`.
4. The job summary prints public keys and timestamps only; the secret key is
   never written to logs, outputs or artifacts.

### One-off setup

```bash
aws secretsmanager create-secret \
  --name ai-net/coordinator \
  --secret-string '{"secretKey":"S…","publicKey":"G…","rotatedAt":"1970-01-01T00:00:00.000Z"}'

gh secret set AWS_SECRETS_MANAGER_ARN --body "$(aws secretsmanager describe-secret \
  --secret-id ai-net/coordinator --query ARN --output text)"
gh secret set AWS_ROTATION_ROLE_ARN --body "arn:aws:iam::<account>:role/ai-net-key-rotation"
gh variable set AWS_REGION --body "us-east-1"
```

The rotation role needs only `secretsmanager:GetSecretValue` and
`secretsmanager:PutSecretValue` on `arn:…:secret:ai-net/coordinator-*`, plus
the GitHub OIDC trust policy for this repository's `rotate-stellar-coordinator-key`
workflow.

## Verifying a rotation

```bash
# Inspect the rotated payload (never paste secretKey into tickets or logs).
aws secretsmanager get-secret-value --secret-id ai-net/coordinator \
  | jq '.SecretString | fromjson | {publicKey, previousPublicKey, rotatedAt}'

# Confirm the backend picked the new material up after its next restart.
docker compose logs backend | grep 'coordinator secret loaded'
```

Unit coverage lives in `backend/tests/coordinator-secret-rotation.test.ts`
(parsing, hydration, 24 h grace window, env fallback, release signing order).

## Emergency rotation (manual)

1. Run the workflow manually with `grace_hours=0` to retire the outgoing key
   immediately, **or** rotate directly:
   ```bash
   cd backend && node scripts/rotate-coordinator-key.js \
     --secret-arn "$AWS_SECRETS_MANAGER_ARN" --region us-east-1 --grace-hours 0
   ```
2. Restart backend pods so `hydrateCoordinatorSecrets()` reloads the material.
3. Re-check reconciliation output for claims signed by the retired key and
   re-submit any that failed mid-flight.

## Checklist after each rotation

- [ ] Workflow completed green; summary shows a new `publicKey`.
- [ ] Backend restart logged `coordinator secret loaded from AWS Secrets Manager`.
- [ ] A test task submission produced a released payment signed with the new key.
- [ ] After the grace window, `previousCoordinatorSecret()` returns null (the
      outgoing key is fully retired).
