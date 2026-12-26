import { withHorizonRetry } from "./horizonRetry";

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeHttpError(status: number): Error {
  return Object.assign(new Error(`HTTP ${status}`), {
    response: { status },
  });
}

/** Advances all pending timers and flushes microtasks in one step. */
async function tickAllTimers(): Promise<void> {
  jest.runAllTimers();
  await Promise.resolve();
}

// ── Setup ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

// ── Retry count ───────────────────────────────────────────────────────────────

describe("retry count", () => {
  it("returns immediately on the first success without retrying", async () => {
    const fn = jest.fn().mockResolvedValue("ok");
    const result = await withHorizonRetry(fn, { attempts: 3, baseDelayMs: 0, jitter: false });
    expect(result).toBe("ok");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("retries the default 3 attempts total on repeated transient failures", async () => {
    const error = new Error("network hiccup");
    const fn = jest
      .fn()
      .mockRejectedValueOnce(error)
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce("recovered");

    const promise = withHorizonRetry(fn, { attempts: 3, baseDelayMs: 0, jitter: false });

    // Allow both retry delays to elapse.
    await tickAllTimers();
    await tickAllTimers();

    await expect(promise).resolves.toBe("recovered");
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("exhausts all attempts and re-throws the last error", async () => {
    const error = new Error("persistent failure");
    const fn = jest.fn().mockRejectedValue(error);

    const promise = withHorizonRetry(fn, { attempts: 3, baseDelayMs: 0, jitter: false });

    await tickAllTimers();
    await tickAllTimers();

    await expect(promise).rejects.toThrow("persistent failure");
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("respects a custom attempts value", async () => {
    const error = new Error("fail");
    const fn = jest.fn().mockRejectedValue(error);

    const promise = withHorizonRetry(fn, { attempts: 5, baseDelayMs: 0, jitter: false });

    // Drain all timers for all 4 retries.
    for (let i = 0; i < 4; i++) {
      await tickAllTimers();
    }

    await expect(promise).rejects.toThrow("fail");
    expect(fn).toHaveBeenCalledTimes(5);
  });
});

// ── Back-off timing ───────────────────────────────────────────────────────────

describe("back-off timing", () => {
  it("waits baseDelayMs before the first retry and doubles for the second", async () => {
    const error = new Error("transient");
    const fn = jest
      .fn()
      .mockRejectedValueOnce(error)
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce("ok");

    const BASE = 500;
    const promise = withHorizonRetry(fn, { attempts: 3, baseDelayMs: BASE, jitter: false });

    // After the first failure, only 500 ms should trigger the second call.
    jest.advanceTimersByTime(BASE - 1);
    await Promise.resolve();
    expect(fn).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(1); // reaches exactly 500 ms
    await Promise.resolve();
    expect(fn).toHaveBeenCalledTimes(2);

    // After the second failure, only 1000 ms should trigger the third call.
    jest.advanceTimersByTime(BASE * 2 - 1);
    await Promise.resolve();
    expect(fn).toHaveBeenCalledTimes(2);

    jest.advanceTimersByTime(1); // reaches exactly 1000 ms
    await Promise.resolve();
    await promise; // resolves now
    expect(fn).toHaveBeenCalledTimes(3);
  });
});

// ── 4xx no-retry ─────────────────────────────────────────────────────────────

describe("4xx no-retry", () => {
  it.each([400, 401, 403, 404, 422, 429])(
    "does not retry HTTP %i and re-throws immediately",
    async (status) => {
      const error = makeHttpError(status);
      const fn = jest.fn().mockRejectedValue(error);

      await expect(
        withHorizonRetry(fn, { attempts: 3, baseDelayMs: 0, jitter: false }),
      ).rejects.toThrow(`HTTP ${status}`);

      // Only one attempt — no retries for client errors.
      expect(fn).toHaveBeenCalledTimes(1);
    },
  );

  it("does retry HTTP 503 (server error)", async () => {
    const error = makeHttpError(503);
    const fn = jest
      .fn()
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce("ok");

    const promise = withHorizonRetry(fn, { attempts: 2, baseDelayMs: 0, jitter: false });
    await tickAllTimers();

    await expect(promise).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("does retry HTTP 504 (gateway timeout)", async () => {
    const error = makeHttpError(504);
    const fn = jest
      .fn()
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce("ok");

    const promise = withHorizonRetry(fn, { attempts: 2, baseDelayMs: 0, jitter: false });
    await tickAllTimers();

    await expect(promise).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

// ── Warn logging ──────────────────────────────────────────────────────────────

describe("warn logging", () => {
  it("logs at warn level on each retry with attempt count", async () => {
    // Import the module-level logger spy via the actual logger factory.
    // We spy on pino's warn method by capturing what the logger child emits.
    const pinoWarn = jest.fn();
    jest.mock("./logger", () => ({
      createLogger: () => ({ warn: pinoWarn }),
    }));

    // Re-require to pick up the mock (manual mock isolation pattern).
    jest.resetModules();
    const { withHorizonRetry: retryWithMock } = await import("./horizonRetry");

    const error = new Error("transient");
    const fn = jest
      .fn()
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce("ok");

    const promise = retryWithMock(fn, { attempts: 2, baseDelayMs: 0, jitter: false });
    await tickAllTimers();
    await promise;

    expect(pinoWarn).toHaveBeenCalledTimes(1);
    expect(pinoWarn).toHaveBeenCalledWith(
      expect.objectContaining({ attempt: 1, maxAttempts: 2 }),
      expect.stringContaining("attempt 1/2"),
    );
  });
});
