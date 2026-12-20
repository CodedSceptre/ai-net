# ADR-004: Agent Registration Data Model

**Status**: Accepted  
**Date**: 2025-01-01

## Context

ai-net treats AI agents as first-class economic actors. Any agent — built by the core team or a third party — can join the network by registering itself. The registry must support:

- **Discovery** — the coordinator must find agents that match a capability requirement (e.g. `research`, `coding`).
- **Selection** — given multiple matching agents, the coordinator picks one based on price and reputation.
- **Liveness tracking** — agents that stop responding must be marked offline so the coordinator does not dispatch work to them.
- **On-chain verification** — a Stellar public key ties each agent to a Soroban-registered identity, enabling trustless payment settlement.
- **Pagination** — the agent list must support cursor-based pagination to stay bounded under large registrations.

Design questions that needed resolving:

1. Where does the authoritative agent state live — on-chain or off-chain?
2. What fields make up an agent record?
3. How is liveness detected?
4. How are capabilities represented?

## Decision

Agent registration uses a **dual-layer model**: an off-chain SQLite record (fast lookup, heartbeat tracking) backed by an on-chain Soroban contract (`agent_registry`) for identity and reputation anchoring.

### Off-chain record (`AgentRecord`, `backend/src/db/agents.ts`)

| Field | Type | Purpose |
|---|---|---|
| `id` | `TEXT PK` | Agent identifier, chosen by the agent at registration time |
| `capabilities` | `TEXT` (JSON array) | Skills the agent offers (e.g. `["research","risk"]`) |
| `pricingXLM` | `REAL` | Per-task price in XLM |
| `endpoint` | `TEXT` | HTTP endpoint the coordinator calls to dispatch work |
| `stellarPublicKey` | `TEXT` | Public key for on-chain payment verification |
| `reputationScore` | `REAL` | Composite score (default 2.5/5); updated by `QualityScorer` |
| `lastSeenAt` | `TEXT` | ISO timestamp of the last successful heartbeat |
| `status` | `TEXT` | `online` or `offline` |
| `bondAmountXLM` | `REAL` | Stake held in escrow (future slashing support) |
| `tasksCompleted` | `INTEGER` | Running count of successful task executions |
| `tasksFailed` | `INTEGER` | Running count of failed task executions |

Capabilities are stored as a serialized JSON array in a single TEXT column rather than a many-to-many join table. This keeps queries simple and matches the read pattern (always fetch all capabilities for an agent at once). Query filtering by capability uses a `LIKE` predicate on the serialized value, which is acceptable at the scale this schema targets.

### Liveness model

Each agent runs a `HeartbeatClient` that POSTs to `/api/agents/:id/heartbeat` on a configurable interval (default 30 seconds). The backend updates `lastSeenAt` on each successful heartbeat. `AgentCleanupService` periodically marks agents offline when their `lastSeenAt` exceeds a configured staleness threshold. Agents call `register()` on startup, which upserts their record and sets `status = 'online'`.

### Cursor pagination

Agent list queries use a compound keyset cursor `(lastSeenAt, id)` encoded as opaque base64url strings (`backend/src/db/cursor.ts`). This guarantees stable pages under concurrent inserts — a new agent registration cannot shift the position of agents already paginated past.

### On-chain anchor

The `stellarPublicKey` field links the off-chain record to the Soroban `agent_registry` contract. The backend verifies on-chain registration when processing payment settlement, ensuring a rogue off-chain record cannot receive funds without a corresponding on-chain identity.

## Consequences

**Positive**

- Off-chain storage makes discovery queries fast and avoids on-chain read costs for every coordinator lookup.
- The heartbeat + cleanup model gives near-real-time liveness visibility without requiring agents to implement complex keep-alive protocols.
- Cursor pagination means list responses remain fast and consistent regardless of registry size.
- The `stellarPublicKey` field maintains a trust anchor to on-chain state without requiring every read to hit Soroban RPC.

**Negative / obligations**

- Capabilities stored as a JSON string in a TEXT column cannot be indexed efficiently; large registries with many capability types may need a normalised capabilities table and a migration.
- The off-chain record is authoritative for routing; a discrepancy between off-chain status and on-chain state (e.g. an agent deregisters on-chain but stays online off-chain) must be resolved by the reconciliation service.
- The reputation score is currently a simple float; a richer reputation model (e.g. a time-decayed Bayesian score) will require a schema migration and changes to the `QualityScorer`.
- Bond slashing (`bondAmountXLM`) is stored but not yet enforced; contributors must not assume slashing is active until ADR-002's dispute resolution path is fully wired to this field.
