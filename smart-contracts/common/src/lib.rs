#![no_std]
//! # ai-net Smart Contracts — Shared Library
//!
//! This crate provides two things shared across every ai-net Soroban contract:
//!
//! 1. **[`ContractError`]** — a namespaced `#[contracterror]` enum whose numeric
//!    codes are unique across all contracts. Ranges are:
//!
//!    | Namespace       | Range   |
//!    |-----------------|---------|
//!    | REGISTRY_1xx    | 100–199 |
//!    | ESCROW_2xx      | 200–299 |
//!    | TASK_3xx        | 300–399 |
//!    | GOVERNANCE_4xx  | 400–499 |
//!    | DISPUTE_5xx     | 500–599 |
//!    | REPUTATION_6xx  | 600–699 |
//!    | ORACLE_7xx      | 700–799 |
//!    | COMMON_8xx      | 800–899 |
//!
//! 2. **Event macros** — re-exported from [`event_standards`] so contracts only
//!    need to depend on this crate, not the sub-module directly.

pub mod errors;
pub mod event_standards;

pub use errors::ContractError;
