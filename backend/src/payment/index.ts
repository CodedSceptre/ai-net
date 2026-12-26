import { trackStellarTransaction } from "../api/middleware/shutdownMiddleware";
import { Keypair } from '@stellar/stellar-sdk';
import type { PaymentReleaseFn } from '../coordinator/coordinator';
import { getTask } from '../coordinator/taskStore';
import {
  activeCoordinatorSecret,
  coordinatorSecretCandidates,
  hydrateCoordinatorSecrets,
} from '../config/secrets';
import { createLogger } from '../utils/logger';

/**
 * Matches the signature of smart-contracts/src/payment/payment.ts releasePayment.
 * Declared here to avoid a cross-package TypeScript rootDir import.
 */
export type StellarReleasePaymentFn = (
  coordinatorKeypair: Keypair,
  agentPublicKey: string,
  taskId: string
) => Promise<string>;

/**
 * Returns a PaymentReleaseFn wired to the real Stellar escrow release.
 *
 * Coordinator secret resolution order (see src/config/secrets.ts):
 *  1. active key rotated into AWS Secrets Manager (`AWS_SECRETS_MANAGER_ARN`);
 *  2. the outgoing key, still valid during the rotation grace window, so
 *     in-flight transactions signed before the rotation keep settling;
 *  3. the `STELLAR_COORDINATOR_SECRET` environment fallback.
 *
 * - No candidate secret → warns and returns a no-op (CI-safe).
 * - stellarRelease not provided → warns and returns a no-op.
 *
 * @param stellarRelease  The underlying Stellar release fn (from smart-contracts).
 *                        Omit when the module is unavailable (e.g. CI).
 */
export function createPaymentReleaseFn(
  stellarRelease?: StellarReleasePaymentFn
): PaymentReleaseFn {
  const logger = createLogger({ module: 'payment-release' });

  // Startup read of the rotated coordinator secret. Fire-and-forget: the
  // release fn below prefers the hydrated AWS material on every call, so a
  // slow Secrets Manager response never blocks boot or payment release.
  void hydrateCoordinatorSecrets();

  const fallbackSecret = activeCoordinatorSecret();
  const fallbackKeypair = fallbackSecret ? Keypair.fromSecret(fallbackSecret) : null;

  if (!fallbackKeypair) {
    logger.warn('STELLAR_COORDINATOR_SECRET not set; payment release skipped');
    return async () => 'noop';
  }

  if (!stellarRelease) {
    logger.warn('Stellar release function unavailable; payment release skipped');
    return async () => 'noop';
  }

  /** Prefer rotated material over the env snapshot captured at startup. */
  const resolveKeypair = (): Keypair | null => {
    const candidates = coordinatorSecretCandidates();
    if (candidates.length > 0) {
      const rotated = candidates[0];
      try {
        return Keypair.fromSecret(rotated);
      } catch (error) {
        logger.warn(
          { err: error instanceof Error ? error.message : String(error) },
          'invalid rotated coordinator secret; falling back to env keypair',
        );
      }
    }
    return fallbackKeypair;
  };

  return async (taskId: string, nodeId: string): Promise<string> => {
    const task = getTask(taskId);
    if (!task) {
      throw new Error(`[payment] Task not found: ${taskId} (node: ${nodeId})`);
    }
    const coordinatorKeypair = resolveKeypair();
    if (!coordinatorKeypair) {
      logger.warn('no coordinator keypair available; payment release skipped');
      return 'noop';
    }
    // task.walletPublicKey is the Stellar address that receives the escrowed payment
    return trackStellarTransaction(() => stellarRelease(coordinatorKeypair, task.walletPublicKey, taskId));
  };
}
