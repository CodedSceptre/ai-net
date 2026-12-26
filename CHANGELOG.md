# Changelog

All notable changes to ai-net are documented here.

This project follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/)
and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- MSRV enforcement: `rust-version = "1.77"` added to all `Cargo.toml` files in `smart-contracts/` workspace (#1105)
- Weekly MSRV CI job (`.github/workflows/rust-msrv.yml`) builds and tests on Rust 1.77 (#1105)

- Local Kubernetes dev overlay (`infra/k8s/dev/`) with `make dev-up` / `make dev-down` targets for single-replica, low-resource cluster development against mocked dependencies (local Redis, testnet RPC defaults). Closes #696.

### Changed
- `smart-contracts/CONTRIBUTING.md` documents the MSRV policy and bump procedure (#1105)

- **Smart Contracts MSRV**: Enforced Minimum Supported Rust Version (MSRV) **1.91.0** via `[workspace.package].rust-version` in `smart-contracts/Cargo.toml`, inherited across all workspace member crates, and verified on every PR/push in `.github/workflows/smart-contracts.yml` (native build, `wasm32v1-none` target build, and core tests). Future MSRV bumps require an explicit PR accompanied by a changelog entry.

### Deprecated

### Removed

### Fixed

### Security

## [0.1.0] - 2026-09-28

### Added

- Stellar-native agent registry, task coordination, and multi-agent workflows.
- Backend APIs for agents and tasks, asynchronous execution, events, and task
  monitoring.
- Frontend agent discovery, task submission, task monitoring, and wallet/payment
  views.
- Stellar payment and Soroban smart-contract packages, with deployment and
  integration documentation.
