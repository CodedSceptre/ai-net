/**
 * Tests for the Venice AI response cache — Issue #1059
 *
 * Covers:
 *  - Cache hit: identical (model, systemPrompt, userPrompt) served from cache
 *  - Cache miss: different prompts do not collide
 *  - TTL expiry: entries are unavailable after their TTL elapses
 *  - LRU eviction: oldest entry is dropped when capacity is exceeded
 *  - Cache key: SHA-256 of (model + systemPrompt + userPrompt)
 *  - Prometheus metrics: hit rate, hit/miss counters
 *  - invalidate(): targeted key removal
 *  - flush(): wipes all entries
 *  - VENICE_CACHE_TTL_SECONDS / VENICE_CACHE_MAX_SIZE env-var config
 */

import {
  VeniceCache,
  buildVeniceCacheKey,
  getVeniceCache,
  setVeniceCache,
  resetVeniceCache,
  getVeniceCachePrometheusMetrics,
  DEFAULT_TTL_SECONDS,
  DEFAULT_MAX_SIZE,
} from './venice';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function freshCache(opts: { ttlSeconds?: number; maxSize?: number } = {}) {
  const cache = new VeniceCache(opts);
  cache.resetCounters();
  return cache;
}

// ---------------------------------------------------------------------------
// 1. buildVeniceCacheKey
// ---------------------------------------------------------------------------

describe('buildVeniceCacheKey', () => {
  it('returns a 64-character hex SHA-256 string', () => {
    const key = buildVeniceCacheKey('gpt-4o', 'You are helpful.', 'Hello');
    expect(key).toMatch(/^[a-f0-9]{64}$/);
  });

  it('is deterministic — same inputs produce the same key', () => {
    const a = buildVeniceCacheKey('model-a', 'sys', 'user');
    const b = buildVeniceCacheKey('model-a', 'sys', 'user');
    expect(a).toBe(b);
  });

  it('differs when only the model changes', () => {
    const a = buildVeniceCacheKey('model-a', 'sys', 'user');
    const b = buildVeniceCacheKey('model-b', 'sys', 'user');
    expect(a).not.toBe(b);
  });

  it('differs when only the system prompt changes', () => {
    const a = buildVeniceCacheKey('model', 'You are a pirate.', 'user');
    const b = buildVeniceCacheKey('model', 'You are a robot.', 'user');
    expect(a).not.toBe(b);
  });

  it('differs when only the user prompt changes', () => {
    const a = buildVeniceCacheKey('model', 'sys', 'What is 2+2?');
    const b = buildVeniceCacheKey('model', 'sys', 'What is 3+3?');
    expect(a).not.toBe(b);
  });

  it('prevents trivial concatenation collisions via null-byte delimiter', () => {
    // Without a delimiter, ("a", "bc", "d") would hash the same as ("ab", "c", "d")
    const a = buildVeniceCacheKey('a', 'bc', 'd');
    const b = buildVeniceCacheKey('ab', 'c', 'd');
    expect(a).not.toBe(b);
  });
});

// ---------------------------------------------------------------------------
// 2. Cache hit
// ---------------------------------------------------------------------------

describe('VeniceCache — cache hit', () => {
  it('returns null on first request (miss), then the stored value on second (hit)', () => {
    const cache = freshCache();

    expect(cache.get('llama-3', 'sys', 'What is AI?')).toBeNull();
    cache.set('llama-3', 'sys', 'What is AI?', 'AI is intelligence exhibited by machines.');
    expect(cache.get('llama-3', 'sys', 'What is AI?')).toBe(
      'AI is intelligence exhibited by machines.',
    );
  });

  it('increments hit counter on a cache hit', () => {
    const cache = freshCache();
    cache.set('m', 's', 'u', 'response');
    cache.get('m', 's', 'u');

    expect(cache.metrics().hits).toBe(1);
    expect(cache.metrics().misses).toBe(0);
  });

  it('hit rate reaches 0.5 after one miss and one hit', () => {
    const cache = freshCache();
    cache.get('m', 's', 'miss'); // miss
    cache.set('m', 's', 'hit', 'value');
    cache.get('m', 's', 'hit'); // hit

    expect(cache.metrics().hitRate).toBeCloseTo(0.5);
  });
});

// ---------------------------------------------------------------------------
// 3. Cache miss
// ---------------------------------------------------------------------------

describe('VeniceCache — cache miss', () => {
  it('returns null for an unknown key', () => {
    const cache = freshCache();
    expect(cache.get('no-model', 'no-sys', 'no-user')).toBeNull();
  });

  it('increments miss counter on a cache miss', () => {
    const cache = freshCache();
    cache.get('m', 's', 'u');

    expect(cache.metrics().misses).toBe(1);
    expect(cache.metrics().hits).toBe(0);
  });

  it('different user prompts are independent entries', () => {
    const cache = freshCache();
    cache.set('m', 's', 'prompt-A', 'answer-A');

    expect(cache.get('m', 's', 'prompt-B')).toBeNull();
  });

  it('hit rate is 0 when only misses have been recorded', () => {
    const cache = freshCache();
    cache.get('m', 's', 'u1');
    cache.get('m', 's', 'u2');

    expect(cache.metrics().hitRate).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// 4. TTL expiry
// ---------------------------------------------------------------------------

describe('VeniceCache — TTL expiry', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('entry is unavailable after its TTL elapses', () => {
    jest.useFakeTimers();
    // 100 ms TTL
    const cache = freshCache({ ttlSeconds: 0.1 });
    cache.set('m', 's', 'u', 'value');

    expect(cache.get('m', 's', 'u')).toBe('value');

    jest.advanceTimersByTime(200);

    expect(cache.get('m', 's', 'u')).toBeNull();
  });

  it('entry with longer TTL survives a shorter elapsed time', () => {
    jest.useFakeTimers();
    const cache = freshCache({ ttlSeconds: 10 }); // 10 s
    cache.set('m', 's', 'u', 'still-alive');

    jest.advanceTimersByTime(5_000); // 5 s elapsed

    expect(cache.get('m', 's', 'u')).toBe('still-alive');
  });

  it('TTL defaults to VENICE_CACHE_TTL_SECONDS env var', () => {
    const original = process.env.VENICE_CACHE_TTL_SECONDS;
    process.env.VENICE_CACHE_TTL_SECONDS = '600';

    jest.useFakeTimers();
    const cache = new VeniceCache();
    cache.resetCounters();
    cache.set('m', 's', 'u', 'env-ttl');

    // Should still be alive at 500 s
    jest.advanceTimersByTime(500_000);
    expect(cache.get('m', 's', 'u')).toBe('env-ttl');

    process.env.VENICE_CACHE_TTL_SECONDS = original ?? '';
  });
});

// ---------------------------------------------------------------------------
// 5. LRU eviction
// ---------------------------------------------------------------------------

describe('VeniceCache — LRU eviction', () => {
  it('evicts the least recently used entry when maxSize is exceeded', async () => {
    const cache = freshCache({ maxSize: 2, ttlSeconds: 3600 });

    cache.set('m', 's', 'prompt-A', 'answer-A');
    cache.set('m', 's', 'prompt-B', 'answer-B');

    // Access A to make it recently used; B becomes LRU
    cache.get('m', 's', 'prompt-A');

    // Adding C should evict B (LRU)
    cache.set('m', 's', 'prompt-C', 'answer-C');

    expect(cache.get('m', 's', 'prompt-A')).toBe('answer-A');
    expect(cache.get('m', 's', 'prompt-C')).toBe('answer-C');
    expect(cache.get('m', 's', 'prompt-B')).toBeNull();
  });

  it('never exceeds the configured max size', () => {
    const maxSize = 5;
    const cache = freshCache({ maxSize, ttlSeconds: 3600 });

    for (let i = 0; i < maxSize + 10; i++) {
      cache.set('m', 's', `prompt-${i}`, `answer-${i}`);
    }

    expect(cache.size()).toBeLessThanOrEqual(maxSize);
  });

  it('maxSize defaults to VENICE_CACHE_MAX_SIZE env var', () => {
    const original = process.env.VENICE_CACHE_MAX_SIZE;
    process.env.VENICE_CACHE_MAX_SIZE = '3';

    const cache = new VeniceCache();
    cache.resetCounters();

    for (let i = 0; i < 5; i++) {
      cache.set('m', 's', `p-${i}`, `v-${i}`);
    }

    expect(cache.size()).toBeLessThanOrEqual(3);
    expect(cache.metrics().maxSize).toBe(3);

    process.env.VENICE_CACHE_MAX_SIZE = original ?? '';
  });
});

// ---------------------------------------------------------------------------
// 6. invalidate() and flush()
// ---------------------------------------------------------------------------

describe('VeniceCache — invalidate / flush', () => {
  it('invalidate() removes a specific entry', () => {
    const cache = freshCache();
    cache.set('m', 's', 'u', 'value');
    cache.invalidate('m', 's', 'u');
    expect(cache.get('m', 's', 'u')).toBeNull();
  });

  it('invalidate() is a no-op for non-existent keys', () => {
    const cache = freshCache();
    expect(() => cache.invalidate('m', 's', 'ghost')).not.toThrow();
  });

  it('flush() removes all entries', () => {
    const cache = freshCache();
    cache.set('m', 's', 'u1', 'v1');
    cache.set('m', 's', 'u2', 'v2');
    cache.flush();

    expect(cache.size()).toBe(0);
    expect(cache.get('m', 's', 'u1')).toBeNull();
    expect(cache.get('m', 's', 'u2')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 7. Singleton helpers
// ---------------------------------------------------------------------------

describe('getVeniceCache / setVeniceCache / resetVeniceCache', () => {
  afterEach(() => {
    resetVeniceCache();
  });

  it('getVeniceCache returns the same instance on repeated calls', () => {
    const a = getVeniceCache();
    const b = getVeniceCache();
    expect(a).toBe(b);
  });

  it('setVeniceCache replaces the singleton', () => {
    const custom = new VeniceCache({ maxSize: 10, ttlSeconds: 60 });
    setVeniceCache(custom);
    expect(getVeniceCache()).toBe(custom);
  });

  it('resetVeniceCache forces a new instance on next getVeniceCache call', () => {
    const first = getVeniceCache();
    resetVeniceCache();
    const second = getVeniceCache();
    expect(first).not.toBe(second);
  });
});

// ---------------------------------------------------------------------------
// 8. Prometheus metric export
// ---------------------------------------------------------------------------

describe('getVeniceCachePrometheusMetrics', () => {
  beforeEach(() => {
    resetVeniceCache();
    setVeniceCache(freshCache());
  });

  afterEach(() => {
    resetVeniceCache();
  });

  it('includes venice_cache_hit_rate gauge', () => {
    const output = getVeniceCachePrometheusMetrics();
    expect(output).toContain('# TYPE venice_cache_hit_rate gauge');
    expect(output).toContain('venice_cache_hit_rate ');
  });

  it('includes venice_cache_hits_total counter', () => {
    const output = getVeniceCachePrometheusMetrics();
    expect(output).toContain('# TYPE venice_cache_hits_total counter');
  });

  it('includes venice_cache_misses_total counter', () => {
    const output = getVeniceCachePrometheusMetrics();
    expect(output).toContain('# TYPE venice_cache_misses_total counter');
  });

  it('includes venice_cache_evictions_total counter', () => {
    const output = getVeniceCachePrometheusMetrics();
    expect(output).toContain('# TYPE venice_cache_evictions_total counter');
  });

  it('includes venice_cache_size gauge', () => {
    const output = getVeniceCachePrometheusMetrics();
    expect(output).toContain('# TYPE venice_cache_size gauge');
  });

  it('reports correct hit rate after a hit and a miss', () => {
    const cache = getVeniceCache();
    cache.get('m', 's', 'miss'); // miss
    cache.set('m', 's', 'hit', 'value');
    cache.get('m', 's', 'hit'); // hit

    const output = getVeniceCachePrometheusMetrics();
    expect(output).toContain('venice_cache_hit_rate 0.5');
    expect(output).toContain('venice_cache_hits_total 1');
    expect(output).toContain('venice_cache_misses_total 1');
  });

  it('reports zero hit rate when no requests have been made', () => {
    const output = getVeniceCachePrometheusMetrics();
    expect(output).toContain('venice_cache_hit_rate 0');
  });
});

// ---------------------------------------------------------------------------
// 9. Default constants
// ---------------------------------------------------------------------------

describe('Default configuration constants', () => {
  it('DEFAULT_TTL_SECONDS is 300 (5 minutes)', () => {
    expect(DEFAULT_TTL_SECONDS).toBe(300);
  });

  it('DEFAULT_MAX_SIZE is 1000', () => {
    expect(DEFAULT_MAX_SIZE).toBe(1000);
  });
});
