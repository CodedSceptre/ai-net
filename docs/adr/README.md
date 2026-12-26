# Architecture Decision Records

This directory contains Architecture Decision Records (ADRs) for ai-net. Each ADR documents a significant design choice: the context that prompted it, the decision made, and the consequences that follow.

## Format

Every ADR uses this structure:

| Section | Contents |
|---|---|
| **Status** | `Accepted`, `Deprecated`, or `Superseded by ADR-NNN` |
| **Context** | The problem, constraints, and alternatives considered |
| **Decision** | The choice made and its rationale |
| **Consequences** | Trade-offs, obligations, and known limitations |

## Index

| ADR | Title |
|---|---|
| [ADR-001](001-storage-selection.md) | Storage selection — SQLite in development, PostgreSQL target |
| [ADR-002](002-payment-layer-stellar.md) | Payment layer — Stellar native over EVM |
| [ADR-003](003-llm-provider-venice-ai.md) | LLM provider — Venice AI |
| [ADR-004](004-agent-registration-data-model.md) | Agent registration data model |
| [ADR-005](005-event-schema-versioning.md) | Event schema versioning |

## Adding a new ADR

1. Copy the template below into a new file named `NNN-short-title.md`.
2. Fill in all four sections.
3. Add a row to the index table above.
4. Open a PR; the ADR is merged when the decision is confirmed.

```markdown
# ADR-NNN: Title

**Status**: Accepted  
**Date**: YYYY-MM-DD

## Context
...

## Decision
...

## Consequences
...
```
