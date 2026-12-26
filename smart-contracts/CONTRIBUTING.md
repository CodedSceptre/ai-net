# Contributing to ai-net

Thank you for your interest in contributing to ai-net! This document covers everything you need to get started.

---

## Ways to Contribute

- Fix bugs or improve documentation
- Build a new specialized agent type
- Improve the Soroban smart contracts
- Write tests
- Open or triage issues

All contributions are welcome regardless of experience level.

---

## Drips Wave

ai-net participates in [Drips Wave](https://www.drips.network) organized by the Stellar Development Foundation. Issues tagged `wave` or `good first issue` are eligible for rewards funded by the Wave pool — free for contributors, free for maintainers.

→ [Browse Wave issues](../../issues?q=label%3Awave)

---

## Getting Started

### 1. Fork and clone

```bash
git clone https://github.com/YOUR_ORG/ai-net.git
cd ai-net
npm install
cp .env.example .env
```

### 2. Set up your environment

Fill in `.env`:

```
STELLAR_SECRET_KEY=your_testnet_secret_key
VENICE_API_KEY=your_venice_api_key
STELLAR_NETWORK=testnet
```

Get a free Stellar testnet account at [laboratory.stellar.org](https://laboratory.stellar.org/#account-creator).  
Get a Venice AI key at [venice.ai](https://venice.ai).

### 3. Run tests

```bash
npm test
```

---

## Workflow

1. Check [ISSUES.md](ISSUES.md) or the [issue tracker](../../issues) for something to work on.
2. Comment on the issue to let others know you're working on it.
3. Create a branch: `git checkout -b feat/your-feature`
4. Make your changes and add tests where relevant.
5. Run `npm test` — all tests must pass.
6. Open a pull request against `main`.

---

## Pull Request Guidelines

- Keep PRs focused. One feature or fix per PR.
- Include a short description of what changed and why.
- Reference the related issue: `Closes #123`.
- Add or update tests for any changed behavior.

---

## Code Style

- TypeScript with strict mode enabled.
- `npm run lint` must pass before submitting.
- Prefer explicit types over `any`.

---

## Questions?

Open a [discussion](../../discussions) or comment on a relevant issue.

---

## Minimum Supported Rust Version (MSRV)

The workspace MSRV is **1.77**. This is enforced via:

- `rust-version = "1.77"` in `Cargo.toml` (workspace and every member crate).
- A weekly CI job (`.github/workflows/rust-msrv.yml`) that builds and tests on the exact MSRV toolchain.
- The pinned dev toolchain in `rust-toolchain.toml` (tracks stable and may be newer than the MSRV).

### Bumping the MSRV

If a dependency or language feature requires a newer Rust version:

1. Update `rust-version` in the workspace `Cargo.toml` and all affected member `Cargo.toml` files.
2. Update the `rust-msrv.yml` workflow (`dtolnay/rust-toolchain@<new-version>` and the `key:` cache field).
3. Add a `### MSRV bump` entry in `CHANGELOG.md` explaining the new minimum and why it changed.
4. Open the PR with the label `msrv-bump` so reviewers know to check downstream consumers.
