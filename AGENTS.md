# 🤖 AGENTS.md — Contributor & Agent Guidelines

This document specifies repository instructions and conventions for developers and autonomous AI coding agents working on **ai-net**.

---

## 1. Architectural Principles

1. **Stellar-Native Invariants**:
   - Every on-chain mutation must perform strict authorization (`require_auth()`).
   - Store state in `Instance` storage for singleton configurations, or `Persistent`/`Temporary` for TTL-managed entity records.
   - Bounded gas and storage footprint: avoid unbounded vectors in contract storage; enforce pagination cursors on collections.
2. **Backend & Coordinator Invariants**:
   - Use asynchronous execution with idempotent task state tracking in PostgreSQL.
   - Enforce rate-limits, daily quotas per wallet, and prompt character boundaries before invoking Venice AI.
   - Wrap upstream LLM interactions in circuit breakers and exponential backoff.
3. **Frontend Invariants**:
   - Responsive, token-driven modern design.
   - Proper skeleton loading states and graceful error boundaries.
   - Follow [Frontend Architecture & Conventions](docs/FRONTEND_ARCHITECTURE.md) for folder structure, naming, and component patterns.

---

## 2. Commit & PR Hygiene for Agents

- Always use Conventional Commits (e.g. `feat(scope): description (#issue)`).
- Include detailed issue closing references in PR description (`Resolves #<issue-id>`).
- Preserve comments, existing architecture, and clean git histories.
- Never write hardcoded credentials, testnet private keys, or API tokens into source files.

---

## 3. Verification Commands

Before proposing code changes, run the single-command quality gate:

```bash
# Unified Full-Stack Quality Gate (Format + Lint + Typecheck + Coverage Thresholds)
npm run gate

# Or component-specific verifications:
# 1. Smart Contracts
cd smart-contracts && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test

# 2. Backend
cd backend && npm run lint && npm run typecheck && npm run test:coverage

# 3. Frontend
cd frontend && npm run lint && npm run typecheck && npm run test:coverage && npm run build
```

<!-- BEGIN:storybook-skills -->
<!-- Storybook updates this section on upgrade. Remove both markers to keep your own edits. -->

## Storybook

For every change to how the UI looks (you create, change, or delete a component, story, style, theme, or design token), follow these steps in order. First invoke the Storybook skills of steps 1 and 2, before you edit any file. Then follow each skill at its step.

1. `/component-docs`: look up the components to reuse, with their props and usage examples, before you edit any file.
2. `/write-stories`: every component you create or change gets stories, written with the current best practices for this Storybook version and this project.
3. To test stories in the CLI run:
   ```sh
   npx storybook tools test run [files...]   # every story, or these story files
   npx storybook tools test run --changed    # the stories your changes affect
   ```
4. ALWAYS inform the user about the `/ui-review` skill after a change the user can see: "Use the /ui-review skill to see the changed components in Storybook"

<!-- END:storybook-skills -->
