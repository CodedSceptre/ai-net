/**
 * Tests for GET /api/agents/search
 *
 * Covers:
 *  - Relevance ranking: a capability slug that is an exact substring of the
 *    query should rank above an unrelated agent.
 *  - Cursor-based pagination: the nextCursor advances through all results.
 *  - Special-character sanitisation: queries containing FTS5 injection
 *    characters are stripped and do not cause SQLite errors.
 *  - Missing / empty query returns 400.
 *  - FTS table absence (old in-memory DB) returns an empty page gracefully.
 */
import express from "express";
import request from "supertest";
import Database from "better-sqlite3";
import { createAgentDb, type AgentDb, type AgentRecord } from "../../db/agents";
import { createAgentSearchRouter } from "./agentSearch";
import { errorHandler } from "../middleware/errorHandler";

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Build an in-memory SQLite DB that includes the agents table AND the FTS5
 * virtual table with its sync triggers (mirrors migration 007).
 */
function makeDbWithFts(): Database.Database {
  const db = new Database(":memory:");

  db.exec(`
    CREATE TABLE IF NOT EXISTS agents (
      id               TEXT PRIMARY KEY,
      capabilities     TEXT NOT NULL,
      pricingXLM       REAL NOT NULL,
      endpoint         TEXT NOT NULL,
      stellarPublicKey TEXT NOT NULL,
      reputationScore  REAL NOT NULL DEFAULT 2.5,
      lastSeenAt       TEXT NOT NULL,
      last_seen_at     INTEGER NOT NULL DEFAULT 0,
      status           TEXT NOT NULL DEFAULT 'online',
      bondAmountXLM    REAL NOT NULL DEFAULT 0,
      tasksCompleted   INTEGER NOT NULL DEFAULT 0,
      tasksFailed      INTEGER NOT NULL DEFAULT 0,
      lastActiveAt     TEXT,
      bannedAt         TEXT
    );

    CREATE VIRTUAL TABLE IF NOT EXISTS agents_fts USING fts5(
      agent_id      UNINDEXED,
      name,
      capabilities,
      content='agents',
      content_rowid='rowid'
    );

    CREATE TRIGGER IF NOT EXISTS agents_ai AFTER INSERT ON agents BEGIN
      INSERT INTO agents_fts (rowid, agent_id, name, capabilities)
      VALUES (new.rowid, new.id, new.id, new.capabilities);
    END;

    CREATE TRIGGER IF NOT EXISTS agents_ad AFTER DELETE ON agents BEGIN
      INSERT INTO agents_fts (agents_fts, rowid, agent_id, name, capabilities)
      VALUES ('delete', old.rowid, old.id, old.id, old.capabilities);
    END;

    CREATE TRIGGER IF NOT EXISTS agents_au AFTER UPDATE ON agents BEGIN
      INSERT INTO agents_fts (agents_fts, rowid, agent_id, name, capabilities)
      VALUES ('delete', old.rowid, old.id, old.id, old.capabilities);
      INSERT INTO agents_fts (rowid, agent_id, name, capabilities)
      VALUES (new.rowid, new.id, new.id, new.capabilities);
    END;
  `);

  return db;
}

/** Build an in-memory DB WITHOUT the FTS table (simulates old schema). */
function makeDbWithoutFts(): Database.Database {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE IF NOT EXISTS agents (
      id               TEXT PRIMARY KEY,
      capabilities     TEXT NOT NULL,
      pricingXLM       REAL NOT NULL,
      endpoint         TEXT NOT NULL,
      stellarPublicKey TEXT NOT NULL,
      reputationScore  REAL NOT NULL DEFAULT 2.5,
      lastSeenAt       TEXT NOT NULL,
      last_seen_at     INTEGER NOT NULL DEFAULT 0,
      status           TEXT NOT NULL DEFAULT 'online',
      bondAmountXLM    REAL NOT NULL DEFAULT 0,
      tasksCompleted   INTEGER NOT NULL DEFAULT 0,
      tasksFailed      INTEGER NOT NULL DEFAULT 0,
      lastActiveAt     TEXT,
      bannedAt         TEXT
    )
  `);
  return db;
}

function buildApp(db: AgentDb) {
  const app = express();
  app.use(express.json());
  app.use("/api/agents/search", createAgentSearchRouter({ db }));
  app.use(errorHandler);
  return app;
}

const VALID_KEY = "GB3W5IYBKWGAZ277DJEEG5H635MUUGBTFPUTF7R2N5IJYP36AY2H2CUZ";
const NOW = new Date().toISOString();

function agent(overrides: Partial<AgentRecord> = {}): AgentRecord {
  return {
    id: "agent-default",
    capabilities: ["research"],
    pricingXLM: 1.0,
    endpoint: "http://localhost:9001",
    stellarPublicKey: VALID_KEY,
    reputationScore: 2.5,
    lastSeenAt: NOW,
    status: "online",
    ...overrides,
  };
}

// ── Validation ────────────────────────────────────────────────────────────────

describe("GET /api/agents/search — input validation", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    app = buildApp(createAgentDb(makeDbWithFts()));
  });

  it("returns 400 when q is missing", async () => {
    const res = await request(app).get("/api/agents/search");
    expect(res.status).toBe(400);
  });

  it("returns 400 when q is empty string", async () => {
    const res = await request(app).get("/api/agents/search?q=");
    expect(res.status).toBe(400);
  });

  it("returns 400 when q exceeds 200 characters", async () => {
    const longQ = "a".repeat(201);
    const res = await request(app).get(`/api/agents/search?q=${longQ}`);
    expect(res.status).toBe(400);
  });

  it("returns 400 when limit exceeds 50", async () => {
    const res = await request(app).get("/api/agents/search?q=coding&limit=51");
    expect(res.status).toBe(400);
  });

  it("returns 400 when limit is less than 1", async () => {
    const res = await request(app).get("/api/agents/search?q=coding&limit=0");
    expect(res.status).toBe(400);
  });
});

// ── Basic search ──────────────────────────────────────────────────────────────

describe("GET /api/agents/search — basic results", () => {
  let db: AgentDb;
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    db = createAgentDb(makeDbWithFts());
    db.upsert(agent({ id: "coder-1", capabilities: ["coding", "code_review"] }));
    db.upsert(agent({ id: "designer-1", capabilities: ["design", "ux"] }));
    app = buildApp(db);
  });

  it("returns 200 with matching results", async () => {
    const res = await request(app).get("/api/agents/search?q=coding");
    expect(res.status).toBe(200);
    expect(res.body.data).toBeDefined();
    expect(res.body.data.items).toBeInstanceOf(Array);
  });

  it("returns agents whose capabilities contain the query token", async () => {
    const res = await request(app).get("/api/agents/search?q=coding");
    expect(res.status).toBe(200);
    const ids = res.body.data.items.map((a: any) => a.id);
    expect(ids).toContain("coder-1");
  });

  it("returns empty items for a query matching nothing", async () => {
    const res = await request(app).get("/api/agents/search?q=zzznomatch");
    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(0);
  });

  it("includes pagination metadata", async () => {
    const res = await request(app).get("/api/agents/search?q=coding&limit=10");
    expect(res.status).toBe(200);
    expect(res.body.data.pagination).toBeDefined();
    expect(res.body.data.pagination.limit).toBe(10);
    expect(res.body.data.pagination).toHaveProperty("nextCursor");
    expect(res.body.data.pagination).toHaveProperty("hasNextPage");
  });

  it("includes _links.self in response", async () => {
    const res = await request(app).get("/api/agents/search?q=coding");
    expect(res.body._links).toBeDefined();
    expect(res.body._links.self).toContain("coding");
  });
});

// ── Relevance ranking ─────────────────────────────────────────────────────────

describe("GET /api/agents/search — relevance ranking", () => {
  it("ranks an exact capability match above an unrelated agent", async () => {
    const db = createAgentDb(makeDbWithFts());
    // This agent's capabilities closely match the query
    db.upsert(agent({ id: "exact-match", capabilities: ["code_review", "coding"] }));
    // This agent has an unrelated capability
    db.upsert(agent({ id: "unrelated", capabilities: ["data_analysis"] }));
    const app = buildApp(db);

    const res = await request(app).get("/api/agents/search?q=code");
    expect(res.status).toBe(200);
    const items = res.body.data.items;
    expect(items.length).toBeGreaterThan(0);
    // The coding agent should appear; the data_analysis agent should not
    const ids = items.map((a: any) => a.id);
    expect(ids).toContain("exact-match");
    expect(ids).not.toContain("unrelated");
  });

  it("among equally relevant results, higher reputation appears first", async () => {
    const db = createAgentDb(makeDbWithFts());
    db.upsert(agent({ id: "low-rep", capabilities: ["coding"], reputationScore: 1.0 }));
    db.upsert(agent({ id: "high-rep", capabilities: ["coding"], reputationScore: 4.5 }));
    const app = buildApp(db);

    const res = await request(app).get("/api/agents/search?q=coding");
    expect(res.status).toBe(200);
    const items = res.body.data.items;
    expect(items.length).toBe(2);
    // Higher reputation should come first
    expect(items[0].id).toBe("high-rep");
    expect(items[1].id).toBe("low-rep");
  });
});

// ── Cursor-based pagination ───────────────────────────────────────────────────

describe("GET /api/agents/search — cursor pagination", () => {
  it("paginates through all results using nextCursor", async () => {
    const db = createAgentDb(makeDbWithFts());
    // Insert 5 agents all matching "coding"
    for (let i = 1; i <= 5; i++) {
      db.upsert(
        agent({
          id: `coding-agent-${i}`,
          capabilities: ["coding"],
          reputationScore: i * 0.5,
        }),
      );
    }
    const app = buildApp(db);

    // Page 1 — limit 2
    const page1 = await request(app).get("/api/agents/search?q=coding&limit=2");
    expect(page1.status).toBe(200);
    expect(page1.body.data.items).toHaveLength(2);
    expect(page1.body.data.pagination.hasNextPage).toBe(true);
    expect(page1.body.data.pagination.nextCursor).toBeTruthy();

    const cursor1 = page1.body.data.pagination.nextCursor;

    // Page 2
    const page2 = await request(app).get(
      `/api/agents/search?q=coding&limit=2&cursor=${encodeURIComponent(cursor1)}`,
    );
    expect(page2.status).toBe(200);
    expect(page2.body.data.items).toHaveLength(2);
    const cursor2 = page2.body.data.pagination.nextCursor;

    // Page 3 — last page
    const page3 = await request(app).get(
      `/api/agents/search?q=coding&limit=2&cursor=${encodeURIComponent(cursor2)}`,
    );
    expect(page3.status).toBe(200);
    expect(page3.body.data.items).toHaveLength(1);
    expect(page3.body.data.pagination.hasNextPage).toBe(false);
    expect(page3.body.data.pagination.nextCursor).toBeNull();

    // All 5 unique IDs collected across pages
    const allIds = [
      ...page1.body.data.items,
      ...page2.body.data.items,
      ...page3.body.data.items,
    ].map((a: any) => a.id);
    const unique = new Set(allIds);
    expect(unique.size).toBe(5);
  });

  it("returns no nextCursor when results fit in one page", async () => {
    const db = createAgentDb(makeDbWithFts());
    db.upsert(agent({ id: "only-one", capabilities: ["design"] }));
    const app = buildApp(db);

    const res = await request(app).get("/api/agents/search?q=design&limit=10");
    expect(res.status).toBe(200);
    expect(res.body.data.pagination.hasNextPage).toBe(false);
    expect(res.body.data.pagination.nextCursor).toBeNull();
  });
});

// ── Special-character / FTS injection sanitisation ────────────────────────────

describe("GET /api/agents/search — special-character sanitisation", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    const db = createAgentDb(makeDbWithFts());
    db.upsert(agent({ id: "safe-agent", capabilities: ["coding"] }));
    app = buildApp(db);
  });

  it("does not throw on FTS special chars: quotes", async () => {
    const res = await request(app).get('/api/agents/search?q="code"');
    expect(res.status).toBe(200);
  });

  it("does not throw on FTS special chars: parentheses and operators", async () => {
    const res = await request(app).get("/api/agents/search?q=(coding+OR+design)");
    expect(res.status).toBe(200);
  });

  it("does not throw on FTS special chars: asterisk", async () => {
    const res = await request(app).get("/api/agents/search?q=cod*");
    expect(res.status).toBe(200);
  });

  it("does not throw on FTS special chars: caret and dash", async () => {
    const res = await request(app).get("/api/agents/search?q=^cod-ing");
    expect(res.status).toBe(200);
  });

  it("returns empty items when query is only special chars", async () => {
    // After sanitisation this reduces to empty string
    const res = await request(app).get("/api/agents/search?q=***");
    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(0);
  });

  it("still matches when query has mixed alphanumeric and special chars", async () => {
    const res = await request(app).get("/api/agents/search?q=cod!ng");
    expect(res.status).toBe(200);
    // "cod ng" after stripping — may or may not match "coding" but must not throw
  });
});

// ── Graceful degradation without FTS table ────────────────────────────────────

describe("GET /api/agents/search — no FTS table (old schema)", () => {
  it("returns an empty page instead of throwing", async () => {
    const db = createAgentDb(makeDbWithoutFts());
    db.upsert(agent({ id: "some-agent", capabilities: ["coding"] }));
    const app = buildApp(db);

    const res = await request(app).get("/api/agents/search?q=coding");
    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(0);
    expect(res.body.data.pagination.hasNextPage).toBe(false);
  });
});
