import { createLogger } from "./logger";

const logger = createLogger({ component: "horizonRetry" });

export interface HorizonRetryOptions {
  /** Maximum number of attempts (including the first). Defaults to 3. */
  attempts?: number;
  /** Base delay in milliseconds before the first retry. Defaults to 500. */
  baseDelayMs?: number;
  /** When true, adds random jitter (0–baseDelayMs) to each delay. Defaults to true. */
  jitter?: boolean;
}

/**
 * Returns the HTTP status code from a Horizon error response, or undefined
 * when the error carries no HTTP status.
 */
function httpStatus(error: unknown): number | undefined {
  const err = error as Record<string, unknown>;
  const status =
    (err?.response as Record<string, unknown>)?.status ??
    err?.status ??
    err?.statusCode;
  return typeof status === "number" ? status : undefined;
}

/**
 * Returns true when the error is a client error (4xx) that should not be
 * retried — the caller sent a bad request and retrying won't help.
 */
function isClientError(error: unknown): boolean {
  const status = httpStatus(error);
  return status !== undefined && status >= 400 && status < 500;
}

/**
 * Wraps an async function with exponential-backoff retry logic for Stellar
 * Horizon calls.
 *
 * - Retries up to `attempts - 1` extra times (default total: 3 attempts).
 * - Base delay starts at `baseDelayMs` (default 500 ms) and doubles each
 *   attempt: 500 ms, 1 000 ms, 2 000 ms, …
 * - Optional full jitter adds a random value in [0, baseDelayMs) to each delay
 *   to avoid thundering-herd effects (enabled by default).
 * - 4xx errors are never retried — a bad request won't succeed on retry.
 * - Each retry attempt is logged at `warn` level with the attempt count and
 *   error message.
 *
 * @param fn - Async factory that performs the Horizon operation.
 * @param options - Optional configuration overrides.
 * @returns The resolved value of `fn` on the first successful attempt.
 * @throws The original error when it is a 4xx client error or all attempts fail.
 */
export async function withHorizonRetry<T>(
  fn: () => Promise<T>,
  options: HorizonRetryOptions = {},
): Promise<T> {
  const maxAttempts = Math.max(1, options.attempts ?? 3);
  const baseDelayMs = Math.max(0, options.baseDelayMs ?? 500);
  const jitter = options.jitter !== false;

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;

      // Never retry client errors — the request is malformed.
      if (isClientError(error)) {
        throw error;
      }

      if (attempt < maxAttempts) {
        const expDelay = baseDelayMs * 2 ** (attempt - 1);
        const jitterMs = jitter ? Math.random() * baseDelayMs : 0;
        const delayMs = expDelay + jitterMs;

        logger.warn(
          {
            attempt,
            maxAttempts,
            delayMs: Math.round(delayMs),
            errorMessage: (error as { message?: string })?.message ?? String(error),
            httpStatus: httpStatus(error),
          },
          `Horizon call failed on attempt ${attempt}/${maxAttempts}, retrying in ${Math.round(delayMs)} ms`,
        );

        await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  throw lastError;
}
