/**
 * walletQuota.ts — Per-wallet daily task quota middleware
 *
 * Tracks how many tasks each wallet has submitted in a 24-hour rolling window
 * and rejects further submissions with HTTP 429 when the quota is exceeded.
 *
 * Key design points:
 *  - Rolling window (not UTC-midnight reset): a wallet that submits at 23:59
 *    is blocked until 23:59 the next day, not 00:00.
 *  - LRU store with a 25-hour TTL: entries auto-evict after they can no longer
 *    affect the rolling window, bounding memory under wallet floods.
 *  - In horizontally-scaled deployments replace the LRU store with a Redis
 *    sorted-set implementation using the same key scheme:
 *      quota:daily:<walletPublicKey>
 *  - Quota limit is read from DAILY_TASK_QUOTA_PER_WALLET (default 50).
 *    Set to 0 to disable quota enforcement.
 *
 * Response on 429:
 *   Status:  429 Too Many Requests
 *   Headers: X-RateLimit-Reset (Unix timestamp when oldest submission falls
 *            out of the 24-h window), Retry-After (seconds until reset)
 *   Body:    { error: { message: "...", code: "DAILY_QUOTA_EXCEEDED" },
 *              limit, remaining: 0, resetAt }
 */

import { LRUCache } from "lru-cache";
import type { Request, Response, NextFunction } from "express";

// ── Types ─────────────────────────────────────────────────────────────────────

/** Rolling-window submission timestamps for a single wallet. */
interface QuotaWindow {
  timestamps: number[];
}

export interface WalletQuotaOptions {
  /**
   * Maximum task submissions allowed per wallet in a 24-hour rolling window.
   * Reads DAILY_TASK_QUOTA_PER_WALLET at instantiation time when omitted.
   * Default: 50.
   */
  dailyLimit?: number;
  /**
   * Rolling window duration in milliseconds. Default: 86 400 000 (24 h).
   */
  windowMs?: number;
  /**
   * Maximum distinct wallet entries held in memory simultaneously.
   * LRU eviction bounds memory under wallet-flood attacks. Default: 50 000.
   */
  maxEntries?: number;
}

// ── Store factory ─────────────────────────────────────────────────────────────

/**
 * Build an LRU store for a given window.
 * Separated so tests can inject a fresh store without touching module state.
 */
function buildStore(windowMs: number, maxEntries: number): LRUCache<string, QuotaWindow> {
  return new LRUCache<string, QuotaWindow>({
    max: maxEntries,
    // Entries that have been quiet longer than the window can never affect the
    // next check, so we can let LRU evict them without data loss.
    ttl: windowMs + 60_000, // small buffer above the window
    updateAgeOnGet: false,
  });
}

// ── Core quota logic ──────────────────────────────────────────────────────────

export interface QuotaState {
  /** Number of submissions recorded in the current window. */
  count: number;
  /** Remaining submissions allowed before hitting the cap. */
  remaining: number;
  /** Unix timestamp (ms) when the oldest recorded submission expires. */
  resetAtMs: number;
  /** True when the wallet is at or over the limit. */
  exceeded: boolean;
}

/**
 * Read (and optionally record) a submission for a wallet against a store.
 *
 * @param store     The LRU quota store.
 * @param wallet    Wallet address used as the cache key.
 * @param limit     Max allowed submissions per window.
 * @param windowMs  Rolling window in milliseconds.
 * @param record    When true, record a new submission timestamp.
 */
export function checkQuota(
  store: LRUCache<string, QuotaWindow>,
  wallet: string,
  limit: number,
  windowMs: number,
  record: boolean,
): QuotaState {
  const now = Date.now();
  const cutoff = now - windowMs;

  let win = store.get(wallet) ?? { timestamps: [] };
  // Prune timestamps that have rolled out of the window.
  win.timestamps = win.timestamps.filter((t) => t > cutoff);

  const oldest = win.timestamps[0];
  const resetAtMs = oldest !== undefined ? oldest + windowMs : now + windowMs;
  const countBefore = win.timestamps.length;

  if (record && countBefore < limit) {
    // Only record when under the limit to avoid inflating the count on blocked
    // requests and incorrectly advancing the reset time.
    win.timestamps.push(now);
    store.set(wallet, win);
  } else if (record && countBefore >= limit) {
    // Still need to persist the pruned array so TTL resets correctly.
    store.set(wallet, win);
  }

  // If we recorded a submission, the effective count is one higher than before.
  // If the wallet was already at or over the limit, no new timestamp was added.
  const effectiveCount = record ? countBefore + (countBefore < limit ? 1 : 0) : countBefore;

  return {
    count: effectiveCount,
    remaining: Math.max(0, limit - effectiveCount),
    resetAtMs,
    exceeded: countBefore >= limit,
  };
}

/**
 * Delete all quota entries for a wallet (used by the admin reset endpoint).
 */
export function clearWalletQuota(
  store: LRUCache<string, QuotaWindow>,
  wallet: string,
): void {
  store.delete(wallet);
}

// ── Middleware factory ────────────────────────────────────────────────────────

export interface WalletQuotaMiddleware {
  /** Express middleware function. */
  middleware: (req: Request, res: Response, next: NextFunction) => void;
  /** Clear quota state for a specific wallet (admin reset). */
  reset: (wallet: string) => void;
  /** Current number of tracked wallet entries. */
  size: () => number;
  /**
   * Read quota state without recording a submission.
   * Useful for the admin status endpoint.
   */
  peek: (wallet: string) => QuotaState;
}

/**
 * Create a per-wallet daily task quota middleware.
 *
 * The middleware:
 *  1. Reads the wallet address from the `walletpublickey` request header or
 *     from `req.user.sub` (JWT auth). Skips quota enforcement when neither is
 *     present (unauthenticated requests) or when the limit is 0.
 *  2. Records a new submission timestamp inside the rolling window.
 *  3. Returns 429 if the wallet has already reached the limit, with
 *     `X-RateLimit-Reset` and `Retry-After` headers.
 */
export function createWalletQuotaMiddleware(
  opts: WalletQuotaOptions = {},
): WalletQuotaMiddleware {
  const windowMs = opts.windowMs ?? 24 * 60 * 60 * 1000;
  const maxEntries = opts.maxEntries ?? 50_000;
  const dailyLimit =
    opts.dailyLimit ??
    ((): number => {
      const raw = process.env.DAILY_TASK_QUOTA_PER_WALLET;
      if (!raw) return 50;
      const n = parseInt(raw, 10);
      return Number.isFinite(n) && n >= 0 ? n : 50;
    })();

  const store = buildStore(windowMs, maxEntries);

  function resolveWallet(req: Request): string | null {
    // JWT-authenticated requests attach the wallet address to req.user.sub.
    if (req.user?.sub && req.user.sub.trim().length > 0) {
      return req.user.sub.trim();
    }
    const header = req.headers["walletpublickey"];
    const walletHeader = Array.isArray(header) ? header[0] : header;
    if (walletHeader && walletHeader.trim().length > 0) {
      return walletHeader.trim();
    }
    return null;
  }

  function middleware(req: Request, res: Response, next: NextFunction): void {
    // Quota disabled.
    if (dailyLimit === 0) {
      return next();
    }

    const wallet = resolveWallet(req);

    // No identifiable wallet — skip enforcement (unauthenticated requests fall
    // through to auth middleware or the route handler).
    if (!wallet) {
      return next();
    }

    const state = checkQuota(store, wallet, dailyLimit, windowMs, true);

    const resetSec = Math.ceil(state.resetAtMs / 1000);

    if (state.exceeded) {
      const retryAfter = Math.max(1, Math.ceil((state.resetAtMs - Date.now()) / 1000));
      res.setHeader("X-RateLimit-Limit", String(dailyLimit));
      res.setHeader("X-RateLimit-Remaining", "0");
      res.setHeader("X-RateLimit-Reset", String(resetSec));
      res.setHeader("Retry-After", String(retryAfter));
      res.status(429).json({
        error: {
          message: `Daily task quota exceeded (max ${dailyLimit} per 24 hours)`,
          code: "DAILY_QUOTA_EXCEEDED",
        },
        limit: dailyLimit,
        remaining: 0,
        resetAt: new Date(state.resetAtMs).toISOString(),
      });
      return;
    }

    // Attach quota state to res.locals so route handlers can include it in
    // responses without an extra store lookup.
    res.locals.quotaRemaining = state.remaining;
    res.locals.quotaResetAt = new Date(state.resetAtMs).toISOString();
    res.setHeader("X-RateLimit-Limit", String(dailyLimit));
    res.setHeader("X-RateLimit-Remaining", String(state.remaining));
    res.setHeader("X-RateLimit-Reset", String(resetSec));

    next();
  }

  return {
    middleware,
    reset(wallet: string): void {
      clearWalletQuota(store, wallet);
    },
    size(): number {
      return store.size;
    },
    peek(wallet: string): QuotaState {
      return checkQuota(store, wallet, dailyLimit, windowMs, false);
    },
  };
}

// ── Module-level singleton ────────────────────────────────────────────────────

/**
 * Singleton middleware instance.
 * Lazily created so tests that override DAILY_TASK_QUOTA_PER_WALLET before
 * importing get the right value.
 */
let _instance: WalletQuotaMiddleware | null = null;

export function getWalletQuotaMiddleware(): WalletQuotaMiddleware {
  if (!_instance) {
    _instance = createWalletQuotaMiddleware();
  }
  return _instance;
}

/** Express middleware bound to the singleton. */
export const walletDailyQuotaMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => getWalletQuotaMiddleware().middleware(req, res, next);

/** Reset quota for a wallet via the singleton (used by admin routes). */
export function resetWalletDailyQuota(wallet: string): void {
  getWalletQuotaMiddleware().reset(wallet);
}

/** Peek at quota state for a wallet via the singleton (used by admin routes). */
export function peekWalletDailyQuota(wallet: string): QuotaState {
  return getWalletQuotaMiddleware().peek(wallet);
}

/**
 * Replace the singleton — for testing only.
 * Call this before importing route modules that use the singleton.
 */
export function setWalletQuotaMiddlewareForTest(instance: WalletQuotaMiddleware): void {
  _instance = instance;
}

export function resetWalletQuotaMiddlewareForTest(): void {
  _instance = null;
}
