#!/usr/bin/env node
/**
 * Rotate the Stellar coordinator keypair (executed by
 * .github/workflows/rotate-stellar-coordinator-key.yml).
 *
 * Steps:
 *  1. generate a fresh coordinator keypair;
 *  2. fund it via Friendbot (testnet/futurenet only);
 *  3. read the previous secret payload from AWS Secrets Manager;
 *  4. write the new payload keeping the outgoing key as `previousSecretKey`,
 *     so the backend can keep settling in-flight transactions for the grace
 *     window (24 h by default).
 *
 * The secret key never reaches stdout, logs or the GitHub Actions summary —
 * only public keys and timestamps are printed.
 *
 * Usage:
 *   node scripts/rotate-coordinator-key.js \
 *     --secret-arn arn:aws:secretsmanager:us-east-1:… \
 *     --region us-east-1 \
 *     --network testnet \
 *     --grace-hours 24 \
 *     [--output-file /tmp/rotation.json]
 */

'use strict';

const {
  GetSecretValueCommand,
  PutSecretValueCommand,
  SecretsManagerClient,
} = require('@aws-sdk/client-secrets-manager');
const { Keypair } = require('@stellar/stellar-sdk');

const FRIENDBOT_URLS = {
  testnet: 'https://friendbot.stellar.org',
  futurenet: 'https://friendbot-futurenet.stellar.org',
};

function parseArgs(argv) {
  const options = {
    network: process.env.STELLAR_NETWORK || 'testnet',
    region: process.env.AWS_REGION || 'us-east-1',
    'grace-hours': process.env.COORDINATOR_ROTATION_GRACE_HOURS || '24',
    'secret-arn': process.env.AWS_SECRETS_MANAGER_ARN || '',
    'output-file': '',
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith('--')) continue;

    const body = arg.slice(2);
    const eq = body.indexOf('=');
    const key = eq >= 0 ? body.slice(0, eq) : body;
    if (!Object.prototype.hasOwnProperty.call(options, key)) continue;

    options[key] = eq >= 0 ? body.slice(eq + 1) : argv[++index];
  }
  return options;
}

function fail(message) {
  console.error(`::error::${message}`);
  process.exit(1);
}

function parsePreviousPayload(raw) {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return { secretKey: raw };
  }
}

async function fundWithFriendbot(publicKey, friendbotUrl) {
  const url = `${friendbotUrl}/?addr=${encodeURIComponent(publicKey)}`;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (response.ok) return;
      console.warn(`::warning::friendbot responded ${response.status}; attempt ${attempt}/3`);
    } catch (error) {
      console.warn(`::warning::friendbot request failed (${error.message}); attempt ${attempt}/3`);
    }
    await new Promise((resolve) => setTimeout(resolve, attempt * 5_000));
  }
  fail(`Friendbot could not fund ${publicKey} after 3 attempts`);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  if (!options['secret-arn']) {
    fail('missing --secret-arn (set the AWS_SECRETS_MANAGER_ARN secret)');
    return;
  }
  const friendbotUrl = FRIENDBOT_URLS[options.network];
  if (!friendbotUrl) {
    fail(`Friendbot funding is only supported on testnet/futurenet, got network=${options.network}`);
    return;
  }

  const keypair = Keypair.random();
  const publicKey = keypair.publicKey();
  await fundWithFriendbot(publicKey, friendbotUrl);

  const client = new SecretsManagerClient({ region: options.region });

  let previousRaw = null;
  try {
    const existing = await client.send(
      new GetSecretValueCommand({ SecretId: options['secret-arn'] }),
    );
    previousRaw = existing.SecretString ?? null;
  } catch (error) {
    if (error.name !== 'ResourceNotFoundException') {
      fail(`reading previous coordinator secret failed: ${error.message}`);
    }
  }

  const previous = parsePreviousPayload(previousRaw);
  const previousSecretKey =
    typeof previous.secretKey === 'string' && previous.secretKey.length > 0
      ? previous.secretKey
      : undefined;

  const payload = {
    secretKey: keypair.secretKey(),
    publicKey,
    previousSecretKey,
    previousPublicKey: previous.publicKey,
    rotatedAt: new Date().toISOString(),
    network: options.network,
    graceHours: Number(options['grace-hours']),
  };

  await client.send(
    new PutSecretValueCommand({
      SecretId: options['secret-arn'],
      SecretString: JSON.stringify(payload),
    }),
  );

  const summary = {
    publicKey,
    previousPublicKey: previous.publicKey || null,
    hadPreviousSecret: Boolean(previousSecretKey),
    rotatedAt: payload.rotatedAt,
    network: payload.network,
    graceHours: payload.graceHours,
    secretArn: options['secret-arn'],
  };

  if (options['output-file']) {
    require('fs').writeFileSync(options['output-file'], JSON.stringify(summary, null, 2));
  }

  console.log(JSON.stringify(summary, null, 2));
  console.log(`::notice::Rotated Stellar coordinator key ${publicKey} at ${payload.rotatedAt}`);
}

main().catch((error) => fail(error && error.stack ? error.stack : String(error)));
