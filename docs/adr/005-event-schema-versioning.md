# ADR-005: Event Schema Versioning

**Status**: Accepted  
**Date**: 2025-01-01

## Context

ai-net uses event sourcing for the task lifecycle. Every state transition — task creation, DAG node start/completion/failure, payment lock/release — is recorded as an immutable event in `task_events`. These events are:

- **Replayed** to rebuild task state after a crash or during reconciliation.
- **Streamed** over SSE to the frontend for real-time updates.
- **Consumed by on-chain watchers** that poll Soroban contract events and synchronise them with the backend event store.

The schema of these events will evolve over time (new fields, new event types). Without a versioning strategy, any schema change that removes or renames a field will silently corrupt consumers reading old records.

Design questions that needed resolving:

1. How do events declare their schema version?
2. What changes require a version bump?
3. How do consumers handle both old and new versions?
4. How is on-chain event versioning related to off-chain versioning?

Alternatives considered:

| Strategy | Notes |
|---|---|
| **Unversioned / implicit** | No version field; consumers break silently on any structural change. Rejected. |
| **Major version in event type name** (`TaskCreated_v2`) | Stable cursor/topic requires renaming subscriptions on every bump. Rejected. |
| **Integer `version` field per event** | Consumers branch explicitly; type discriminator remains stable across versions. Chosen. |
| **Full schema registry (Avro / Protobuf)** | Strong typing and schema evolution guarantees; significant tooling overhead for a TypeScript/Node backend. Deferred. |

## Decision

Every event record carries an integer `version` field. The current version is `CURRENT_EVENT_VERSION`, defined in `backend/src/events/eventTypes.ts` and enforced by Zod schemas in `backend/src/events/schemaRegistry.ts`.

### Compatibility rules

| Change type | Version bump required? |
|---|---|
| Add a new optional field to an existing event | No |
| Remove a field | Yes |
| Rename a field | Yes |
| Change the type of an existing field | Yes |
| Add a new event type | No |

Adding optional fields without bumping the version keeps v1 events valid as v2 events (the new fields are absent, which Zod treats as `undefined`). Consumers must therefore tolerate unknown fields and must not use `Exact<T>` casts that reject additional properties.

### Consumer behaviour

Consumers branch on `version` before accessing version-specific fields:

```typescript
if (event.version >= 2 && event.payload.agentId) {
  // use agentId
}
```

During a rolling upgrade a consumer may receive an event with a version higher than its current schema. The consumer should log a warning, process the event using the highest known schema, and ignore unrecognised fields.

### Migration path

When a breaking change is required:

1. Bump `CURRENT_EVENT_VERSION` in `eventTypes.ts`.
2. Add Zod schemas for the new version in `schemaRegistry.ts`.
3. Add migration logic in `migrateEvent()` so old records can be read back through the new schema.
4. Update `docs/EVENTS.md` with worked examples for the new version.
5. Add tests in `backend/tests/eventSchemaRegistry.test.ts`.

### On-chain event versioning

Soroban contracts (`task_store`, `agent_registry`) emit their own versioned events using a `version: u32` field in the contract event payload. These versions are independent of the backend event-sourcing versions but follow the same compatibility rules: append-only within a version, breaking changes bump the version, topic pairs remain stable. See `smart-contracts/docs/TASK_STORE_EVENTS.md` for the contract-side schema.

The backend reconciliation worker polls Soroban RPC for contract events and translates them into backend events, applying version branching at the boundary.

### Replay

`backend/src/events/replay.ts` reads all events for a task from the database and projects them into current state. Because events are immutable and the `migrateEvent()` function upgrades old records on read, replay is always correct regardless of which schema version was current when an event was originally written.

## Consequences

**Positive**

- An explicit `version` field makes schema evolution visible in code and in stored data; debugging a consumer breakage reduces to checking the version value.
- Append-only-within-version semantics mean most real-world changes (adding a new optional field) require no migration logic and no consumer coordination.
- The `migrateEvent()` function centralises all upgrade logic, keeping consumer code free of ad-hoc `if old-format then ...` guards.
- Stable event type discriminators mean SSE subscriptions, log parsers, and monitoring dashboards do not need to change their topic filters when a payload evolves.

**Negative / obligations**

- Every breaking change requires a migration function and a documentation update; contributors must not add fields to the payload types without checking whether the change is breaking.
- The in-process schema registry is not a distributed schema registry (e.g. Confluent Schema Registry); it cannot enforce compatibility at publish time for external consumers outside this repository.
- On-chain and off-chain version numbers are independent integers; a consumer that conflates the two will misinterpret events. The boundary translation in the reconciliation worker is the only place that maps between them.
- As the event log grows, replay time grows linearly. Snapshotting current task state to avoid full replay from the beginning of time is not yet implemented and will be needed before the event log becomes large.
