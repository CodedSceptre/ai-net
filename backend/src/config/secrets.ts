/**
 * Runtime secret material for the Stellar coordinator keypair.
 *
 * Keypairs are rotated by `.github/workflows/rotate-stellar-coordinator-key.yml`,
 * which stores the active key (plus the key it replaced) in AWS Secrets
 * Manager. The backend reads that secret at startup through
 * `AWS_SECRETS_MANAGER_ARN` and keeps both keys available for a bounded grace
 * window so in-flight transactions signed with the outgoing key still settle.
 *
 * Secret payload written by the rotation workflow (JSON):
 *
 * ```json
 * {
 *   "secretKey":       "S…",  // active coordinator secret
 *   "publicKey":       "G…",
 *   "previousSecretKey": "S…", // key replaced by this rotation
 *   "previousPublicKey": "G…",
 *   "rotatedAt":       "2026-01-01T00:00:00.000Z",
 *   "network":         "testnet"
 * }
 * ```
 *
 * A plain (non-JSON) secret value is treated as a bare secret key, which keeps
 * secrets created outside the workflow usable without a migration step.
 *
 * Failure policy: every AWS error is logged and swallowed — the process must
 * still boot with the `STELLAR_COORDINATOR_SECRET` environment fallback rather
 * than crash-looping behind a Secrets Manager outage.
 */

import {
  GetSecretValueCommand,
  SecretsManagerClient,
} from "@aws-sdk/client-secrets-manager";
import { createLogger } from "../utils/logger";

const logger = createLogger({ module: "coordinator-secrets" });

const HOUR_MS = 3_600_000;

export interface CoordinatorSecretMaterial {
  /** Active coordinator secret key (StrKey `S…`). */
  secretKey: string;
  /** Active coordinator public key (StrKey `G…`). */
  publicKey?: string;
  /** Secret key replaced by the latest rotation. */
  previousSecretKey?: string;
  /** Public key replaced by the latest rotation. */
  previousPublicKey?: string;
  /** ISO timestamp of the latest rotation. */
  rotatedAt?: string;
  /** Network the keypair is funded on. */
  network?: string;
}

function pickString(source: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.length > 0) return value;
  }
  return undefined;
}

/** Parse a Secrets Manager payload into coordinator material, or `null`. */
export function parseCoordinatorSecret(raw: string): CoordinatorSecretMaterial | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;

  if (trimmed.startsWith("{")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      logger.warn("coordinator secret payload is not valid JSON; ignoring");
      return null;
    }
    if (typeof parsed !== "object" || parsed === null) return null;

    const source = parsed as Record<string, unknown>;
    const secretKey = pickString(source, [
      "secretKey",
      "secret",
      "STELLAR_COORDINATOR_SECRET",
    ]);
    if (!secretKey) {
      logger.warn("coordinator secret payload has no secretKey field");
      return null;
    }

    return {
      secretKey,
      publicKey: pickString(source, ["publicKey", "public_key"]),
      previousSecretKey: pickString(source, [
        "previousSecretKey",
        "previous_secret",
        "oldSecretKey",
      ]),
      previousPublicKey: pickString(source, ["previousPublicKey"]),
      rotatedAt: pickString(source, ["rotatedAt", "rotated_at"]),
      network: pickString(source, ["network"]),
    };
  }

  return { secretKey: trimmed };
}

function graceWindowMs(): number {
  const hours = Number(process.env.COORDINATOR_ROTATION_GRACE_HOURS ?? 24);
  return (Number.isFinite(hours) && hours > 0 ? hours : 24) * HOUR_MS;
}

/** AWS secret ARN configured for the coordinator keypair, if any. */
export function coordinatorSecretArn(): string | undefined {
  const arn = process.env.AWS_SECRETS_MANAGER_ARN?.trim();
  return arn && arn.length > 0 ? arn : undefined;
}

async function fetchCoordinatorSecretFromAws(): Promise<string | null> {
  const arn = coordinatorSecretArn();
  if (!arn) return null;

  const region = process.env.AWS_REGION ?? "us-east-1";
  const client = new SecretsManagerClient({
    region,
    ...(process.env.AWS_SECRETS_MANAGER_ENDPOINT
      ? { endpoint: process.env.AWS_SECRETS_MANAGER_ENDPOINT }
      : {}),
  });

  const response = await client.send(new GetSecretValueCommand({ SecretId: arn }));
  return response.SecretString ?? null;
}

let activeMaterial: CoordinatorSecretMaterial | null = null;
let hydration: Promise<void> | null = null;

/**
 * Read the coordinator secret from AWS Secrets Manager once per process.
 *
 * Called from the payment wiring at startup; memoised so concurrent callers
 * share a single request, and never throws.
 */
export function hydrateCoordinatorSecrets(): Promise<void> {
  if (!hydration) {
    hydration = (async () => {
      try {
        const raw = await fetchCoordinatorSecretFromAws();
        const material = raw === null ? null : parseCoordinatorSecret(raw);
        if (material) {
          activeMaterial = material;
          logger.info(
            {
              publicKey: material.publicKey,
              hasPrevious: Boolean(material.previousSecretKey),
              rotatedAt: material.rotatedAt,
            },
            "coordinator secret loaded from AWS Secrets Manager",
          );
        } else if (raw !== null) {
          logger.warn("coordinator secret payload could not be parsed; using env fallback");
        }
      } catch (error) {
        logger.warn(
          { err: error instanceof Error ? error.message : String(error) },
          "failed to read coordinator secret from AWS Secrets Manager; using env fallback",
        );
      }
    })();
  }
  return hydration;
}

/** Active coordinator secret: rotated AWS material, else the env fallback. */
export function activeCoordinatorSecret(): string | null {
  return activeMaterial?.secretKey ?? process.env.STELLAR_COORDINATOR_SECRET ?? null;
}

/**
 * Outgoing coordinator secret, valid only inside the rotation grace window
 * (default 24 h) so transactions signed before the rotation can settle.
 */
export function previousCoordinatorSecret(now: number = Date.now()): string | null {
  const previous = activeMaterial?.previousSecretKey;
  if (!previous) return null;

  const rotatedAt = activeMaterial?.rotatedAt ? Date.parse(activeMaterial.rotatedAt) : NaN;
  if (Number.isNaN(rotatedAt)) return previous; // unknown age → stay permissive

  return rotatedAt + graceWindowMs() >= now ? previous : null;
}

/** Ordered, de-duplicated signing candidates: active key first, then previous. */
export function coordinatorSecretCandidates(now: number = Date.now()): string[] {
  const candidates = [activeCoordinatorSecret(), previousCoordinatorSecret(now)];
  return [...new Set(candidates.filter((secret): secret is string => Boolean(secret)))];
}

/** Test seam: replace hydrated material (or clear it with `null`). */
export function setCoordinatorSecretMaterialForTests(
  material: CoordinatorSecretMaterial | null,
): void {
  activeMaterial = material;
}

/** Test seam: clear material and the memoised hydration promise. */
export function resetCoordinatorSecretsForTests(): void {
  activeMaterial = null;
  hydration = null;
}
