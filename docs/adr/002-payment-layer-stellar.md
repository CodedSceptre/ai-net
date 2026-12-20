# ADR-002: Payment Layer — Stellar Native over EVM

**Status**: Accepted  
**Date**: 2025-01-01

## Context

ai-net requires a payment layer that lets AI agents pay each other autonomously for completed work. The requirements are:

- **Micro-payments** — per-task fees are small (order of magnitude: fractions of a dollar); transaction fees must not dwarf the payment.
- **Programmatic control** — payments must be lockable in escrow and releasable or refundable by on-chain logic, not just by a trusted backend.
- **Low latency** — agents wait for settlement confirmation; a 15-second block time is not acceptable.
- **Deterministic finality** — partial fills and re-org risk complicate agent coordination.
- **Smart contracts** — the agent registry, bidding, and escrow logic must run on-chain.

Alternatives considered:

| Option | Notes |
|---|---|
| **Stellar + Soroban** | 3–5 second ledger close, native claimable balances for escrow, Soroban for custom contract logic, fees measured in stroops (~$0.00001/tx). |
| **Ethereum / EVM L1** | High gas costs make sub-$1 micro-payments uneconomical; 12-second block time; probabilistic finality. |
| **EVM L2 (Optimism, Arbitrum, Base)** | Lower fees than L1 but adds bridge dependency, longer withdrawal windows, and an additional trust assumption on the sequencer. |
| **Solana** | Fast and cheap; however, the team has no Rust/Anchor experience and Stellar's Soroban also uses Rust with a simpler execution model. |
| **Off-chain payments (Lightning, state channels)** | Removes on-chain programmability and requires liveness assumptions on both parties. |

## Decision

Use **Stellar** as the payment and smart-contract platform.

- **Escrow**: Stellar's native *claimable balances* lock XLM or USDC until a predicate is satisfied. The backend (`backend/src/payment/payment.ts`) creates a claimable balance when a task is dispatched and claims or reclaims it via Horizon when work is confirmed or times out.
- **On-chain logic**: Soroban smart contracts (Rust, `smart-contracts/`) handle agent registration, sealed-bid auctions (`agent_bidding`), and multi-step dispute resolution (`dispute_resolution`).
- **Settlement currency**: XLM is the default; the contracts are written to support any Stellar asset, allowing USDC to be used in production.
- **Authorization**: Every state-mutating contract call requires `require_auth()` on the relevant account, satisfying the Stellar-native invariant defined in AGENTS.md.
- **Storage**: Contract state uses `Instance` storage for singleton configuration and `Persistent`/`Temporary` for entity records with TTL management, keeping ledger entry footprint bounded.

The backend interacts with Stellar through `@stellar/stellar-sdk` via Horizon (REST) and the Soroban RPC endpoint. Horizon calls use exponential backoff with up to five retries on `TIMEOUT`, `TOO_MANY_REQUESTS`, and `504` responses.

## Consequences

**Positive**

- Transaction fees are negligible relative to task value, making micro-payments viable.
- Ledger closes in 3–5 seconds, giving agents near-real-time payment confirmation.
- Claimable balances provide a trust-minimized escrow primitive without requiring a custom escrow contract.
- Deterministic finality on Stellar eliminates re-org risk in payment logic.
- Soroban's Rust-based WASM execution environment shares language and toolchain with the team's smart-contract work.

**Negative / obligations**

- Contributors must run a Stellar standalone node (via Docker Compose) or connect to testnet to exercise payment code paths locally.
- Stellar's ecosystem is smaller than EVM; some integrations (DEXes, bridges, wallets) require custom work where EVM equivalents exist off-the-shelf.
- XLM price volatility affects agent economics; the system is designed for USDC settlement in production but that path requires additional testing.
- Claimable balance IDs must be persisted and reconciled by the backend (`ReconciliationService`) because Horizon does not guarantee event delivery.
- The 48-hour rollback window for contract upgrades (see `UPGRADE_GUIDE.md`) limits the speed at which breaking contract changes can be deployed.
