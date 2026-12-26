/**
 * Tests for the per-wallet daily task quota middleware (Issue #1046).
 *
 * Covers:
 *  - Under quota: request is allowed, quota headers are set
 *  - At quota: the last allowed request succeeds (remaining = 0)
 *  - Over quota: 429 with correct body, X-RateLimit-Reset, and Retry-After headers
 *  - Admin reset: clearing quota allows requests again
 *  - Different wallets are tracked independently
 *  - Anonymous / missing wallet skips enforcement
 *  - DAILY_TASK_QUOTA_PER_WALLET=0 disables enforcement
 *  - Rolling window: submissions older than 24 h fall out
 */

import express, { type Request, type Response } from "express";
import request from "supertest";
import {
  createWalletQuotaMiddleware,
  checkQuota,
  clearWalletQuota,
  resetWalletQuotaMiddlewareForTest,
} from "./walletQuota";
import { LRUCache } from "lru-cache";

// ── Helpers ───────────────────────────────────────────────────────────────────

const WALLET_A = "GABCDE111111111111111111111111111111111111111111111111111111";
const WALLET_B = "GABCDE222222222222222222222222222222222222222222222222222222";

function buildApp(limit: number, windowMs = 24 * 60 * 60 * 1000) {
  const quota = createWalletQuotaMiddleware({ dailyLimit: limit, windowMs });
  const app = express();
  app.use(quota.middleware);
  app.post("/api/tasks", (_req: Request, res: Response) => {
    res.status(201).json({ ok: true, remaining: res.locals.quotaRemaining });
  });
  return { app, quota };
}

// ── Under quota ───────────────────────────────────────────────────────────────

describe("under quota", () => {
  it("allows the request and returns 201", async () => {
    const { app } = buildApp(5);
    const res = await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    expect(res.status).toBe(201);
  });

  it("sets X-RateLimit-Limit header", async () => {
    const { app } = buildApp(5);
    const res = await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    expect(res.headers["x-ratelimit-limit"]).toBe("5");
  });

  it("sets X-RateLimit-Remaining, decrementing with each request", async () => {
    const { app } = buildApp(5);
    const res1 = await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    const res2 = await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    expect(res1.headers["x-ratelimit-remaining"]).toBe("4");
    expect(res2.headers["x-ratelimit-remaining"]).toBe("3");
  });

  it("sets X-RateLimit-Reset as a future Unix timestamp", async () => {
    const before = Math.floor(Date.now() / 1000);
    const { app } = buildApp(5);
    const res = await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    const reset = parseInt(res.headers["x-ratelimit-reset"] as string, 10);
    expect(Number.isFinite(reset)).toBe(true);
    expect(reset).toBeGreaterThan(before);
    // Reset at most 24 h + 60 s in the future.
    expect(reset).toBeLessThanOrEqual(before + 24 * 3600 + 60);
  });

  it("exposes remaining quota via res.locals.quotaRemaining", async () => {
    const { app } = buildApp(5);
    const res = await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    expect(res.body.remaining).toBe(4);
  });
});

// ── At quota ──────────────────────────────────────────────────────────────────

describe("at quota (last allowed request)", () => {
  it("returns 201 on the exactly-at-limit request", async () => {
    const { app } = buildApp(3);
    for (let i = 0; i < 2; i++) {
      await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    }
    // 3rd request is at the limit and should still succeed.
    const res = await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    expect(res.status).toBe(201);
    expect(res.headers["x-ratelimit-remaining"]).toBe("0");
  });
});

// ── Over quota ────────────────────────────────────────────────────────────────

describe("over quota (429)", () => {
  it("returns 429 on the request beyond the limit", async () => {
    const { app } = buildApp(2);
    await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    const res = await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    expect(res.status).toBe(429);
  });

  it("includes DAILY_QUOTA_EXCEEDED error code", async () => {
    const { app } = buildApp(1);
    await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    const res = await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    expect(res.body.error.code).toBe("DAILY_QUOTA_EXCEEDED");
  });

  it("sets X-RateLimit-Remaining to 0 on 429", async () => {
    const { app } = buildApp(1);
    await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    const res = await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    expect(res.headers["x-ratelimit-remaining"]).toBe("0");
  });

  it("sets X-RateLimit-Reset to a future Unix timestamp on 429", async () => {
    const before = Math.floor(Date.now() / 1000);
    const { app } = buildApp(1);
    await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    const res = await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    const reset = parseInt(res.headers["x-ratelimit-reset"] as string, 10);
    expect(Number.isFinite(reset)).toBe(true);
    expect(reset).toBeGreaterThan(before);
  });

  it("sets Retry-After to a positive integer on 429", async () => {
    const { app } = buildApp(1);
    await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    const res = await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    const retryAfter = parseInt(res.headers["retry-after"] as string, 10);
    expect(retryAfter).toBeGreaterThanOrEqual(1);
  });

  it("includes limit and resetAt in 429 body", async () => {
    const { app } = buildApp(1);
    await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    const res = await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    expect(res.body.limit).toBe(1);
    expect(res.body.remaining).toBe(0);
    expect(typeof res.body.resetAt).toBe("string");
  });
});

// ── Admin reset ───────────────────────────────────────────────────────────────

describe("reset()", () => {
  it("allows requests again after the quota is reset", async () => {
    const { app, quota } = buildApp(1);
    await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    const blocked = await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    expect(blocked.status).toBe(429);

    quota.reset(WALLET_A);

    const allowed = await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    expect(allowed.status).toBe(201);
  });

  it("does not affect other wallets", async () => {
    const { app, quota } = buildApp(1);
    await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    await request(app).post("/api/tasks").set("walletpublickey", WALLET_B);

    quota.reset(WALLET_A);

    // WALLET_A is cleared.
    const allowedA = await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    expect(allowedA.status).toBe(201);

    // WALLET_B is still blocked.
    const blockedB = await request(app).post("/api/tasks").set("walletpublickey", WALLET_B);
    expect(blockedB.status).toBe(429);
  });
});

// ── Per-wallet isolation ──────────────────────────────────────────────────────

describe("per-wallet isolation", () => {
  it("tracks quotas independently per wallet", async () => {
    const { app } = buildApp(2);

    // Exhaust WALLET_A.
    await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    const blockedA = await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    expect(blockedA.status).toBe(429);

    // WALLET_B still has quota.
    const allowedB = await request(app).post("/api/tasks").set("walletpublickey", WALLET_B);
    expect(allowedB.status).toBe(201);
  });
});

// ── Missing / anonymous wallet ────────────────────────────────────────────────

describe("missing wallet header", () => {
  it("skips quota enforcement when no wallet header is present", async () => {
    const { app } = buildApp(1);
    // First request uses the wallet and exhausts it.
    await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);

    // A request without a wallet header should still be allowed (no enforcement).
    const res = await request(app).post("/api/tasks");
    expect(res.status).toBe(201);
  });
});

// ── Disabled quota (limit = 0) ────────────────────────────────────────────────

describe("quota disabled (dailyLimit = 0)", () => {
  it("allows unlimited requests", async () => {
    const { app } = buildApp(0);
    for (let i = 0; i < 20; i++) {
      const res = await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
      expect(res.status).toBe(201);
    }
  });
});

// ── Rolling window expiry ─────────────────────────────────────────────────────

describe("rolling window expiry", () => {
  it("accepts requests again after the window has elapsed", async () => {
    const windowMs = 50; // very short window for testing
    const { app } = buildApp(1, windowMs);

    await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    const blocked = await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    expect(blocked.status).toBe(429);

    // Wait for the window to pass.
    await new Promise((r) => setTimeout(r, windowMs + 20));

    const allowed = await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    expect(allowed.status).toBe(201);
  });
});

// ── size() ────────────────────────────────────────────────────────────────────

describe("size()", () => {
  it("tracks the number of distinct wallets", async () => {
    const { app, quota } = buildApp(10);
    expect(quota.size()).toBe(0);
    await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    expect(quota.size()).toBe(1);
    await request(app).post("/api/tasks").set("walletpublickey", WALLET_B);
    expect(quota.size()).toBe(2);
  });
});

// ── peek() ────────────────────────────────────────────────────────────────────

describe("peek()", () => {
  it("returns the current quota state without recording a submission", async () => {
    const { app, quota } = buildApp(5);
    await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);

    const state = quota.peek(WALLET_A);
    expect(state.count).toBe(1);
    expect(state.remaining).toBe(4);
    expect(state.exceeded).toBe(false);
  });

  it("reports exceeded=true when the wallet is at or over the limit", async () => {
    const { app, quota } = buildApp(1);
    await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);

    const state = quota.peek(WALLET_A);
    expect(state.exceeded).toBe(true);
    expect(state.remaining).toBe(0);
  });
});

// ── checkQuota unit tests ─────────────────────────────────────────────────────

describe("checkQuota (unit)", () => {
  function makeStore() {
    return new LRUCache<string, { timestamps: number[] }>({
      max: 100,
      ttl: 25 * 60 * 60 * 1000,
      updateAgeOnGet: false,
    });
  }

  it("returns count=0 for a new wallet", () => {
    const store = makeStore();
    const state = checkQuota(store, "wallet1", 10, 24 * 3600 * 1000, false);
    expect(state.count).toBe(0);
    expect(state.remaining).toBe(10);
    expect(state.exceeded).toBe(false);
  });

  it("records a submission when record=true", () => {
    const store = makeStore();
    checkQuota(store, "wallet1", 10, 24 * 3600 * 1000, true);
    const state = checkQuota(store, "wallet1", 10, 24 * 3600 * 1000, false);
    expect(state.count).toBe(1);
  });

  it("does not record when at the limit and record=true", () => {
    const store = makeStore();
    // Fill up to limit.
    for (let i = 0; i < 3; i++) {
      checkQuota(store, "wallet1", 3, 24 * 3600 * 1000, true);
    }
    // Try one more.
    const state = checkQuota(store, "wallet1", 3, 24 * 3600 * 1000, true);
    expect(state.exceeded).toBe(true);
    // Count should still be 3, not 4.
    const peek = checkQuota(store, "wallet1", 3, 24 * 3600 * 1000, false);
    expect(peek.count).toBe(3);
  });

  it("prunes timestamps outside the window", () => {
    const store = makeStore();
    const windowMs = 100;
    // Record one submission.
    checkQuota(store, "wallet1", 10, windowMs, true);
    // Wait for it to expire.
    return new Promise<void>((resolve) => {
      setTimeout(() => {
        const state = checkQuota(store, "wallet1", 10, windowMs, false);
        expect(state.count).toBe(0);
        resolve();
      }, windowMs + 20);
    });
  });
});

// ── clearWalletQuota unit test ────────────────────────────────────────────────

describe("clearWalletQuota (unit)", () => {
  it("removes the entry from the store", () => {
    const store = new LRUCache<string, { timestamps: number[] }>({
      max: 100,
      ttl: 25 * 60 * 60 * 1000,
      updateAgeOnGet: false,
    });
    checkQuota(store, "wallet1", 10, 24 * 3600 * 1000, true);
    expect(store.size).toBe(1);
    clearWalletQuota(store, "wallet1");
    expect(store.size).toBe(0);
  });
});

// ── DAILY_TASK_QUOTA_PER_WALLET env var ───────────────────────────────────────

describe("DAILY_TASK_QUOTA_PER_WALLET env var", () => {
  afterEach(() => {
    resetWalletQuotaMiddlewareForTest();
    delete process.env.DAILY_TASK_QUOTA_PER_WALLET;
  });

  it("reads the limit from env when no dailyLimit option is provided", async () => {
    process.env.DAILY_TASK_QUOTA_PER_WALLET = "2";
    // Create after env is set.
    const quota = createWalletQuotaMiddleware();
    const app = express();
    app.use(quota.middleware);
    app.post("/api/tasks", (_req, res) => res.status(201).json({ ok: true }));

    await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    const res = await request(app).post("/api/tasks").set("walletpublickey", WALLET_A);
    expect(res.status).toBe(429);
    expect(res.headers["x-ratelimit-limit"]).toBe("2");
  });

  it("defaults to 50 when env is not set", () => {
    const quota = createWalletQuotaMiddleware();
    // We can't easily verify 50 without 50 requests, but we can verify
    // the limit header reflects 50.
    const app = express();
    app.use(quota.middleware);
    app.post("/api/tasks", (_req, res) => res.status(201).json({ ok: true }));

    return request(app)
      .post("/api/tasks")
      .set("walletpublickey", WALLET_A)
      .then((res) => {
        expect(res.headers["x-ratelimit-limit"]).toBe("50");
      });
  });
});
