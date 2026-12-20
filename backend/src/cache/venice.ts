/**
 * Venice AI response cache — Issue #1059
 *
 * Wraps Venice AI calls with an in-memory LRU cache keyed by a SHA-256 of
 * (model + system prompt + user prompt).
 *
 * ## Configuration (env vars)
 *
 * | Variable                    | Default | Description                                  |
 * |-----------------------------|---------|----------------------------------------------|
 * | `VENICE_CACHE_TTL_SECONDS`  | `300`   | Per-entry TTL in seconds (5 min default).    |
 * | `VENICE_CACHE_MAX_SIZE`     | `1000`  | Maximum entries before LRU eviction occurs.  |
 *
 * ## Cache key
 *
 * ```
 * SHA-256(model + "\x00" + systemPrompt + "\x00" + userPrompt)
 * ```
 *
 * The null-byte delimiter prevents collisions across fields.
 *
 * ## Prometheus export
 *
 * Call `getVeniceCachePrometheusMetrics()` from the `/metrics` scrape handler
 * to include the `venice_cache_hit_rate` gauge in the text exposition.
 *
 * ## Usage
 *
 * ```ts
 * const cache = getVeniceCache();
 *
 * const cached = cache.get(model, systemPrompt, userPrompt);
 * if (cached !== null) return cached;
 *
 * const response = await callVeniceAI(model, systemPrompt, userPrompt);
 * cache.set(model, systemPrompt, userPrompt, response);
 * return response;
 * ```
 */

import { createHash } from 'node:crypto';
import { LRUCache } from 'lru-cache';
import { createLogger } from '../utils/logger.js';

const logger = createLogger({ module: 'venice-cache' });

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** Default TTL in seconds (5 minutes). */
export const DEFAULT_TTL_SECONDS = 300;
/** Default maximum number of cache entries before LRU eviction. */
export const DEFAULT_MAX_SIZE = 1000;

export interface VeniceCacheConfig {
  /** TTL for cached responses in seconds. Default: 300 (5 min). */
  ttlSeconds?: number;
  /** Maximum number of entries before LRU eviction. Default: 1000. */
  maxSize?: number;
}

function resolveTtlSeconds(): number {
  const raw = process.env.VENICE_CACHE_TTL_SECONDS;
  if (raw !== undefined) {
    const parsed = parseInt(raw, 10);
    if (!Number.isNaN(parsed) && parsed >= 0) return parsed;
  }
  return DEFAULT_TTL_SECONDS;
}

function resolveMaxSize(): number {
  const raw = process.env.VENICE_CACHE_MAX_SIZE;
  if (raw !== undefined) {
    const parsed = parseInt(raw, 10);
    if (!Number.isNaN(parsed) && parsed > 0) return parsed;
  }
  return DEFAULT_MAX_SIZE;
}

// ---------------------------------------------------------------------------
// Cache key
// ---------------------------------------------------------------------------

/**
 * Build a deterministic cache key from the three prompt components.
 *
 * Uses a null-byte delimiter between fields to prevent hash collisions that
 * would arise if model/prompts were simply concatenated.
 *
 * @returns Lowercase hex SHA-256 digest (64 chars).
 */
export function buildVeniceCacheKey(
  model: string,
  systemPrompt: string,
  userPrompt: string,
): string {
  return createHash('sha256')
    .update(model)
    .update('\x00')
    .update(systemPrompt)
    .update('\x00')
    .update(userPrompt)
    .digest('hex');
}

// ---------------------------------------------------------------------------
// Cache entry
// ---------------------------------------------------------------------------

export interface VeniceCacheEntry {
  /** Raw LLM response text. */
  content: string;
  /** Unix ms timestamp when this entry was stored. */
  createdAt: number;
}

// ---------------------------------------------------------------------------
// Counters (module-level singletons)
// ---------------------------------------------------------------------------

let _hits = 0;
let _misses = 0;
let _evictions = 0;

export interface VeniceCacheMetrics {
  hits: number;
  misses: number;
  evictions: number;
  size: number;
  maxSize: number;
  /** Fraction of requests that were cache hits; `0` when no requests recorded. */
  hitRate: number;
}

// ---------------------------------------------------------------------------
// VeniceCache class
// ---------------------------------------------------------------------------

export class VeniceCache {
  private readonly lru: LRUCache<string, VeniceCacheEntry>;
  private readonly ttlMs: number;
  private readonly maxSize: number;

  constructor(config: VeniceCacheConfig = {}) {
    const ttlSeconds = config.ttlSeconds ?? resolveTtlSeconds();
    this.maxSize = config.maxSize ?? resolveMaxSize();
    this.ttlMs = ttlSeconds * 1_000;

    this.lru = new LRUCache<string, VeniceCacheEntry>({
      max: this.maxSize,
      // Per-item TTL support (lru-cache v10).
      ttl: this.ttlMs,
      allowStale: false,
      // Track evictions so we can expose the counter.
      disposeAfter: () => {
        _evictions++;
      },
    });
  }

  /**
   * Retrieve a cached Venice AI response.
   *
   * @returns The cached content string, or `null` on a miss or expired entry.
   */
  get(model: string, systemPrompt: string, userPrompt: string): string | null {
    const key = buildVeniceCacheKey(model, systemPrompt, userPrompt);
    const entry = this.lru.get(key);
    if (entry === undefined) {
      _misses++;
      return null;
    }
    _hits++;
    logger.debug({ model, hitRate: this.hitRate() }, 'venice cache hit');
    return entry.content;
  }

  /**
   * Store a Venice AI response in the cache.
   *
   * Existing entries for the same key are overwritten (idempotent refresh).
   */
  set(
    model: string,
    systemPrompt: string,
    userPrompt: string,
    content: string,
  ): void {
    const key = buildVeniceCacheKey(model, systemPrompt, userPrompt);
    const entry: VeniceCacheEntry = { content, createdAt: Date.now() };
    // Per-item TTL takes precedence over the constructor default when specified.
    this.lru.set(key, entry, { ttl: this.ttlMs });
  }

  /**
   * Explicitly remove one entry.  No-op if the key is not present.
   */
  invalidate(model: string, systemPrompt: string, userPrompt: string): void {
    const key = buildVeniceCacheKey(model, systemPrompt, userPrompt);
    this.lru.delete(key);
  }

  /** Remove all entries from the cache. */
  flush(): void {
    this.lru.clear();
  }

  /** Current number of live (non-expired) entries. */
  size(): number {
    return this.lru.size;
  }

  /** Hit rate as a fraction in `[0, 1]`. */
  hitRate(): number {
    const total = _hits + _misses;
    return total === 0 ? 0 : _hits / total;
  }

  /**
   * Snapshot of all cache counters.  Suitable for Prometheus export and health
   * dashboards.
   */
  metrics(): VeniceCacheMetrics {
    return {
      hits: _hits,
      misses: _misses,
      evictions: _evictions,
      size: this.lru.size,
      maxSize: this.maxSize,
      hitRate: this.hitRate(),
    };
  }

  /** Reset hit/miss/eviction counters — test teardown only. */
  resetCounters(): void {
    _hits = 0;
    _misses = 0;
    _evictions = 0;
  }
}

// ---------------------------------------------------------------------------
// Singleton
// ---------------------------------------------------------------------------

let _instance: VeniceCache | null = null;

/**
 * Returns the process-wide singleton `VeniceCache`.
 *
 * The first call constructs the cache with values read from env vars
 * (`VENICE_CACHE_TTL_SECONDS`, `VENICE_CACHE_MAX_SIZE`).  Subsequent calls
 * return the same instance.
 *
 * To inject a custom instance (e.g. in tests) call `setVeniceCache()` first.
 */
export function getVeniceCache(): VeniceCache {
  if (_instance === null) {
    _instance = new VeniceCache();
  }
  return _instance;
}

/** Override the singleton — primarily for tests. */
export function setVeniceCache(cache: VeniceCache): void {
  _instance = cache;
}

/** Reset the singleton — test teardown. */
export function resetVeniceCache(): void {
  _instance = null;
}

// ---------------------------------------------------------------------------
// Prometheus export helper
// ---------------------------------------------------------------------------

/**
 * Generate Prometheus text-format lines for the Venice cache metrics.
 *
 * Integrates with the existing `generatePrometheusMetrics()` collector in
 * `src/services/prometheus.ts`.
 *
 * Example output:
 * ```
 * # HELP venice_cache_hit_rate Fraction of Venice AI requests served from cache (0..1)
 * # TYPE venice_cache_hit_rate gauge
 * venice_cache_hit_rate 0.72
 * # HELP venice_cache_hits_total Total Venice AI cache hits
 * # TYPE venice_cache_hits_total counter
 * venice_cache_hits_total 720
 * ...
 * ```
 */
export function getVeniceCachePrometheusMetrics(): string {
  const m = getVeniceCache().metrics();
  const lines: string[] = [];

  lines.push('# HELP venice_cache_hit_rate Fraction of Venice AI requests served from cache (0..1)');
  lines.push('# TYPE venice_cache_hit_rate gauge');
  lines.push(`venice_cache_hit_rate ${m.hitRate}`);

  lines.push('# HELP venice_cache_hits_total Total Venice AI cache hits');
  lines.push('# TYPE venice_cache_hits_total counter');
  lines.push(`venice_cache_hits_total ${m.hits}`);

  lines.push('# HELP venice_cache_misses_total Total Venice AI cache misses');
  lines.push('# TYPE venice_cache_misses_total counter');
  lines.push(`venice_cache_misses_total ${m.misses}`);

  lines.push('# HELP venice_cache_evictions_total Total Venice AI cache evictions due to LRU or TTL');
  lines.push('# TYPE venice_cache_evictions_total counter');
  lines.push(`venice_cache_evictions_total ${m.evictions}`);

  lines.push('# HELP venice_cache_size Current number of entries in the Venice AI response cache');
  lines.push('# TYPE venice_cache_size gauge');
  lines.push(`venice_cache_size ${m.size}`);

  lines.push('# HELP venice_cache_max_size Maximum capacity of the Venice AI response cache');
  lines.push('# TYPE venice_cache_max_size gauge');
  lines.push(`venice_cache_max_size ${m.maxSize}`);

  return lines.join('\n') + '\n';
}
