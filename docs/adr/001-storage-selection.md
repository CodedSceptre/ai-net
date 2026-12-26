# ADR-001: Storage Selection — SQLite in Development, PostgreSQL Target

**Status**: Accepted  
**Date**: 2025-01-01

## Context

The backend needs persistent storage for three distinct concerns:

- **Payments** — claimable-balance records with locked/released/refunded states.
- **Agents** — registry of registered agents with capabilities, pricing, reputation, and heartbeat timestamps.
- **Tasks & events** — task lifecycle records, a per-task event log for event-sourcing, and quality scores.

Each of these is append-heavy with relatively narrow query patterns (lookup by ID, filtered lists, cursor pagination). The team operates across local development machines, CI, and a Docker Compose stack, which creates a strong preference for a zero-infrastructure option during early development.

Alternatives considered:

| Option | Notes |
|---|---|
| **SQLite (better-sqlite3)** | Zero infrastructure, single-file, synchronous API, easy CI setup, adequate for low-to-medium concurrency. |
| **PostgreSQL** | Production-grade concurrency, advanced indexing, row-level locking, native JSON columns, essential at scale. |
| **Redis only** | Fast but no durability guarantee; not suitable as a primary store. |
| **MongoDB** | Flexible schema but adds operational overhead and doesn't fit the relational shape of the data. |

## Decision

Use **SQLite** (`better-sqlite3`) as the primary persistence engine for local development and CI. Each concern runs in its own database file (`payments.db`, `agents.db`, `tasks.db`) with its own migration sequence under `backend/src/db/migrations/`.

The database layer is wrapped behind a connection pool (`backend/src/db/pool.ts`) and each concern exposes a typed DAO interface (e.g. `createPaymentDb`, `createAgentDb`). This abstraction keeps the rest of the application decoupled from the storage driver.

SQLite databases are opened in WAL mode with periodic checkpoint, vacuum, and backup performed by `DbMaintenanceService`. A pool of up to four readers share a single writer connection to stay within SQLite's write-serialization model.

**Migration path to PostgreSQL**: The DAO interfaces and migration runner (`migrator.ts`) are intentionally driver-agnostic; `better-sqlite3` calls are confined to the pool and migration modules. Switching to `pg` requires replacing those two modules and re-writing the SQL dialect differences (parameter syntax, `RETURNING`, advisory locks for migrations). The architecture docs reference PostgreSQL in the production diagram to signal this intent.

## Consequences

**Positive**

- No external service required to run the backend locally or in CI.
- Deterministic, synchronous reads make unit tests fast and reliable without mocking.
- Three independent database files mean a migration failure in one concern cannot corrupt another.
- WAL mode gives concurrent readers without blocking the writer, which covers the agent heartbeat and event log access patterns.

**Negative / obligations**

- SQLite does not support multiple writers from separate processes; horizontal scaling requires migrating to PostgreSQL before adding a second backend instance.
- Some PostgreSQL-only features (advisory locks, `ON CONFLICT DO UPDATE … RETURNING`, materialized views) must be avoided or shimmed until the migration.
- The production architecture diagram in `docs/architecture/index.md` shows PostgreSQL; contributors must be aware that the running implementation uses SQLite until an explicit migration is performed.
- The maintenance service (WAL checkpoint, vacuum, backup) adds operational code that PostgreSQL would handle with standard tooling.
