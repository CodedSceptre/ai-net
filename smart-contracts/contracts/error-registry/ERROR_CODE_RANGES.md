# Error Code Ranges

This document defines the numeric code ranges reserved for each ai-net smart
contract in the shared `ContractError` enum
(`smart-contracts/common/src/errors.rs`).

| Namespace       | Range   | Contract(s)             | Description                          |
|-----------------|---------|-------------------------|--------------------------------------|
| `REGISTRY_1xx`  | 100–199 | `agent_registry`        | Agent registration & lookup errors   |
| `ESCROW_2xx`    | 200–299 | `payment_escrow`        | Escrow lifecycle errors              |
| `TASK_3xx`      | 300–399 | `task_store`            | Task storage & status errors         |
| `GOVERNANCE_4xx`| 400–499 | `agent_governance`      | Proposal, voting & execution errors  |
| `DISPUTE_5xx`   | 500–599 | `dispute_resolution`    | Dispute & arbitration errors         |
| `REPUTATION_6xx`| 600–699 | `reputation`            | Score, vesting & penalty errors      |
| `ORACLE_7xx`    | 700–799 | `oracle_manager`        | Price feed & staleness errors        |
| `COMMON_8xx`    | 800–899 | shared / multi-contract | Generic cross-contract errors        |

## Rules

1. **Never renumber** an existing variant after on-chain deployment.
2. Add new codes **at the end of their range** (ascending).
3. If a range reaches 99 allocated codes, allocate a new range (900–999, etc.)
   and document it here.
4. Keep this table in sync with `smart-contracts/common/src/errors.rs`.

## Adding a New Code

1. Open `smart-contracts/common/src/errors.rs`.
2. Find the range for your contract.
3. Append the new variant after the last existing one in that range.
4. Update this table with a row for the new code.
5. Update the TypeScript SDK mapping in
   `smart-contracts/sdk/errorCodes.ts`.

## TypeScript SDK

The TypeScript SDK at `smart-contracts/sdk/errorCodes.ts` maps each numeric code
to a human-readable message for use in frontend and backend error reporting.
