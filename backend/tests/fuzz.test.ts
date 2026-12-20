/**
 * Property-based fuzz tests for backend input validation.
 *
 * Uses fast-check to generate arbitrary inputs and confirm that every Zod
 * schema either accepts a structurally valid value or rejects with a
 * structured ZodError — never throws an unhandled exception or returns a
 * corrupt parsed value.
 *
 * Three surfaces are targeted per issue #981:
 *   1. Task submission body  (POST /api/tasks)
 *   2. Agent registration payload  (POST /api/agents/register)
 *   3. Pagination cursor parsing  (decodeCursor / paginationSchema)
 *
 * Run duration is controlled externally via FUZZ_RUNS (defaults to 500 so the
 * suite stays fast in regular CI; the nightly workflow sets it to 200 000).
 */

import fc from "fast-check";
import { ZodError } from "zod";
import { createTaskSchema } from "../src/schemas/task";
import { registerAgentSchema } from "../src/schemas/agent";
import { paginationSchema } from "../src/schemas/common";
import { decodeCursor, encodeCursor } from "../src/db/cursor";

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Number of fast-check runs per property.
 *
 * CI default: 500 (a few seconds).
 * Nightly: 200 000 (set via FUZZ_RUNS env var in the workflow).
 */
const NUM_RUNS = Number(process.env.FUZZ_RUNS ?? 500);

/**
 * Discriminated union returned by safeParseOrFail.
 *
 * Allows callers to narrow the type in each branch without casting.
 */
type ParseResult<T> = { ok: true; data: T } | { ok: false; error: ZodError };

/**
 * Assert a Zod parse never throws outside of ZodError.
 *
 * Returns a discriminated-union value so callers can branch on `ok` and get
 * the right type without casts.
 */
function safeParseOrFail<T>(
  schema: {
    safeParse: (v: unknown) =>
      | { success: true; data: T }
      | { success: false; error: ZodError };
  },
  value: unknown,
): ParseResult<T> {
  const result = schema.safeParse(value);
  if (result.success) return { ok: true, data: result.data };
  return { ok: false, error: result.error };
}

/**
 * Corpus file helper.
 *
 * When a property fails, fast-check records a minimal counter-example in
 * the FUZZ_CORPUS_DIR directory. The workflow uploads that directory as an
 * artifact so failures can be reproduced locally.
 */
function recordFailure(label: string, counterExample: unknown): void {
  if (!process.env.FUZZ_CORPUS_DIR) return;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fs = require("fs") as typeof import("fs");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const path = require("path") as typeof import("path");
  const dir = process.env.FUZZ_CORPUS_DIR;
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${label}-${Date.now()}.json`);
  fs.writeFileSync(file, JSON.stringify(counterExample, null, 2));
}

// ── Arbitraries ──────────────────────────────────────────────────────────────

/** Any string, including NUL bytes, Unicode surrogates and very long values. */
const anyString = fc.oneof(
  fc.string(),
  fc.string({ minLength: 0, maxLength: 100_001 }), // exceeds MAX_PROMPT_LENGTH
  fc.unicodeString(),
  fc.base64String(),
  fc.constant(""),
  fc.constant("\x00\x01\x02\x03"),
  fc.constant("\r\n\t"),
  fc.constant("a".repeat(10_001)),
);

/** Any numeric value including edge cases. */
const anyNumber = fc.oneof(
  fc.integer(),
  fc.float({ noNaN: false }),
  fc.constant(0),
  fc.constant(-0),
  fc.constant(Infinity),
  fc.constant(-Infinity),
  fc.constant(NaN),
  fc.constant(Number.MAX_SAFE_INTEGER),
  fc.constant(Number.MIN_SAFE_INTEGER),
);

/** Arbitrary JSON-compatible value (depth-bounded). */
const anyJsonValue = fc.jsonValue({ maxDepth: 4 });

// ── 1. Task submission body ──────────────────────────────────────────────────

describe("fuzz: task submission body", () => {
  it("never panics on arbitrary input objects", () => {
    fc.assert(
      fc.property(anyJsonValue, (value) => {
        try {
          const result = safeParseOrFail(createTaskSchema, value);
          if (result.ok) {
            // Accepted values must conform to the schema contract.
            expect(typeof result.data.prompt).toBe("string");
            expect(result.data.prompt.length).toBeGreaterThan(0);
            expect(["low", "normal", "high", "critical"]).toContain(result.data.priority);
          } else {
            // Rejected values must carry a structured ZodError.
            expect(result.error).toBeInstanceOf(ZodError);
            expect(result.error.issues.length).toBeGreaterThan(0);
          }
        } catch (err) {
          recordFailure("task-submission-object", { value, err: String(err) });
          throw err;
        }
      }),
      { numRuns: NUM_RUNS, verbose: false },
    );
  });

  it("never panics on arbitrary prompt strings", () => {
    fc.assert(
      fc.property(anyString, (prompt) => {
        try {
          const result = safeParseOrFail(createTaskSchema, { prompt });
          if (result.ok) {
            // Control characters (except HT/LF/CR) must be stripped.
            expect(result.data.prompt).not.toMatch(/[\x00-\x08\x0E-\x1F]/);
          } else {
            expect(result.error).toBeInstanceOf(ZodError);
          }
        } catch (err) {
          recordFailure("task-submission-prompt", { prompt, err: String(err) });
          throw err;
        }
      }),
      { numRuns: NUM_RUNS, verbose: false },
    );
  });

  it("never panics on arbitrary budget and priority values", () => {
    fc.assert(
      fc.property(
        fc.record({
          prompt: anyString,
          maxBudgetXLM: fc.oneof(anyNumber, anyString, fc.constant(undefined), fc.constant(null)),
          priority: fc.oneof(anyString, anyNumber, fc.constant(undefined)),
          walletPublicKey: fc.oneof(anyString, fc.constant(undefined)),
          agentPreferences: fc.oneof(
            fc.array(anyString, { maxLength: 20 }),
            fc.constant(undefined),
            anyJsonValue,
          ),
        }),
        (body) => {
          try {
            const result = safeParseOrFail(createTaskSchema, body);
            expect(typeof result.ok).toBe("boolean");
          } catch (err) {
            recordFailure("task-submission-fields", { body, err: String(err) });
            throw err;
          }
        },
      ),
      { numRuns: NUM_RUNS, verbose: false },
    );
  });
});

// ── 2. Agent registration payload ───────────────────────────────────────────

describe("fuzz: agent registration payload", () => {
  it("never panics on arbitrary input objects", () => {
    fc.assert(
      fc.property(anyJsonValue, (value) => {
        try {
          const result = safeParseOrFail(registerAgentSchema, value);
          if (result.ok) {
            expect(typeof result.data.agentId).toBe("string");
            expect(result.data.agentId.length).toBeGreaterThan(0);
            expect(Array.isArray(result.data.capabilities)).toBe(true);
            expect(result.data.capabilities.length).toBeGreaterThan(0);
            expect(result.data.pricingXLM).toBeGreaterThan(0);
            expect(() => new URL(result.data.endpoint)).not.toThrow();
            expect(/^G[A-Z2-7]{55}$/.test(result.data.stellarPublicKey)).toBe(true);
          } else {
            expect(result.error).toBeInstanceOf(ZodError);
            expect(result.error.issues.length).toBeGreaterThan(0);
          }
        } catch (err) {
          recordFailure("agent-registration-object", { value, err: String(err) });
          throw err;
        }
      }),
      { numRuns: NUM_RUNS, verbose: false },
    );
  });

  it("never panics on arbitrary stellarPublicKey strings", () => {
    fc.assert(
      fc.property(anyString, (key) => {
        try {
          const payload = {
            agentId: "agent-1",
            capabilities: ["inference"],
            pricingXLM: 0.1,
            endpoint: "https://example.com",
            stellarPublicKey: key,
          };
          const result = safeParseOrFail(registerAgentSchema, payload);
          if (result.ok) {
            expect(/^G[A-Z2-7]{55}$/.test(result.data.stellarPublicKey)).toBe(true);
          } else {
            expect(result.error).toBeInstanceOf(ZodError);
          }
        } catch (err) {
          recordFailure("agent-registration-stellar-key", { key, err: String(err) });
          throw err;
        }
      }),
      { numRuns: NUM_RUNS, verbose: false },
    );
  });

  it("never panics on arbitrary endpoint URLs", () => {
    fc.assert(
      fc.property(anyString, (endpoint) => {
        try {
          const payload = {
            agentId: "agent-1",
            capabilities: ["inference"],
            pricingXLM: 0.5,
            endpoint,
            stellarPublicKey: "GCEZWKCA5VLDNRLN3RPRJMRZOX3Z6G5CHCGDG6NXGPTVMLHK4HZ7HHNN",
          };
          const result = safeParseOrFail(registerAgentSchema, payload);
          if (result.ok) {
            expect(() => new URL(result.data.endpoint)).not.toThrow();
          } else {
            expect(result.error).toBeInstanceOf(ZodError);
          }
        } catch (err) {
          recordFailure("agent-registration-endpoint", { endpoint, err: String(err) });
          throw err;
        }
      }),
      { numRuns: NUM_RUNS, verbose: false },
    );
  });

  it("never panics on arbitrary capabilities arrays", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.array(anyString, { maxLength: 50 }),
          fc.array(anyJsonValue, { maxLength: 10 }),
          anyJsonValue,
        ),
        (capabilities) => {
          try {
            const payload = {
              agentId: "agent-1",
              capabilities,
              pricingXLM: 0.5,
              endpoint: "https://example.com",
              stellarPublicKey: "GCEZWKCA5VLDNRLN3RPRJMRZOX3Z6G5CHCGDG6NXGPTVMLHK4HZ7HHNN",
            };
            const result = safeParseOrFail(registerAgentSchema, payload);
            expect(typeof result.ok).toBe("boolean");
          } catch (err) {
            recordFailure("agent-registration-capabilities", { capabilities, err: String(err) });
            throw err;
          }
        },
      ),
      { numRuns: NUM_RUNS, verbose: false },
    );
  });
});

// ── 3. Pagination cursor parsing ─────────────────────────────────────────────

describe("fuzz: pagination cursor parsing", () => {
  it("decodeCursor never throws on arbitrary strings", () => {
    fc.assert(
      fc.property(anyString, (cursor) => {
        try {
          // decodeCursor must return null for bad input, never throw.
          const decoded = decodeCursor(cursor);
          expect(decoded === null || typeof decoded === "object").toBe(true);
        } catch (err) {
          recordFailure("cursor-decode-string", { cursor, err: String(err) });
          throw err;
        }
      }),
      { numRuns: NUM_RUNS, verbose: false },
    );
  });

  it("decodeCursor never throws on arbitrary binary-like base64 strings", () => {
    fc.assert(
      fc.property(fc.base64String(), (cursor) => {
        try {
          const decoded = decodeCursor(cursor);
          expect(decoded === null || typeof decoded === "object").toBe(true);
        } catch (err) {
          recordFailure("cursor-decode-base64", { cursor, err: String(err) });
          throw err;
        }
      }),
      { numRuns: NUM_RUNS, verbose: false },
    );
  });

  it("roundtrips a valid task cursor through encode → decode", () => {
    fc.assert(
      fc.property(
        fc.record({
          createdAt: fc.date({ min: new Date(0) }).map((d) => d.toISOString()),
          id: fc.string({ minLength: 1, maxLength: 64 }),
        }),
        ({ createdAt, id }) => {
          try {
            const encoded = encodeCursor({ createdAt, id });
            const decoded = decodeCursor(encoded);
            expect(decoded).not.toBeNull();
            expect(decoded!.createdAt).toBe(createdAt);
            expect(decoded!.id).toBe(id);
          } catch (err) {
            recordFailure("cursor-roundtrip-task", { createdAt, id, err: String(err) });
            throw err;
          }
        },
      ),
      { numRuns: NUM_RUNS, verbose: false },
    );
  });

  it("roundtrips a valid agent cursor through encode → decode", () => {
    fc.assert(
      fc.property(
        fc.record({
          lastSeenAt: fc.date({ min: new Date(0) }).map((d) => d.toISOString()),
          id: fc.string({ minLength: 1, maxLength: 64 }),
        }),
        ({ lastSeenAt, id }) => {
          try {
            const encoded = encodeCursor({ lastSeenAt, id });
            const decoded = decodeCursor(encoded);
            expect(decoded).not.toBeNull();
            expect(decoded!.lastSeenAt).toBe(lastSeenAt);
            expect(decoded!.id).toBe(id);
          } catch (err) {
            recordFailure("cursor-roundtrip-agent", { lastSeenAt, id, err: String(err) });
            throw err;
          }
        },
      ),
      { numRuns: NUM_RUNS, verbose: false },
    );
  });

  it("paginationSchema never panics on arbitrary page/pageSize inputs", () => {
    fc.assert(
      fc.property(
        fc.record({
          page: fc.oneof(anyNumber, anyString, fc.constant(undefined), fc.constant(null)),
          pageSize: fc.oneof(anyNumber, anyString, fc.constant(undefined), fc.constant(null)),
        }),
        (query) => {
          try {
            const result = safeParseOrFail(paginationSchema, query);
            if (result.ok) {
              expect(Number.isInteger(result.data.page)).toBe(true);
              expect(result.data.page).toBeGreaterThanOrEqual(1);
              expect(Number.isInteger(result.data.pageSize)).toBe(true);
              expect(result.data.pageSize).toBeGreaterThanOrEqual(1);
              expect(result.data.pageSize).toBeLessThanOrEqual(100);
            } else {
              expect(result.error).toBeInstanceOf(ZodError);
            }
          } catch (err) {
            recordFailure("pagination-schema", { query, err: String(err) });
            throw err;
          }
        },
      ),
      { numRuns: NUM_RUNS, verbose: false },
    );
  });

  it("paginationSchema never panics on deeply nested or non-object values", () => {
    fc.assert(
      fc.property(anyJsonValue, (value) => {
        try {
          const result = safeParseOrFail(paginationSchema, value);
          expect(typeof result.ok).toBe("boolean");
        } catch (err) {
          recordFailure("pagination-arbitrary", { value, err: String(err) });
          throw err;
        }
      }),
      { numRuns: NUM_RUNS, verbose: false },
    );
  });
});
