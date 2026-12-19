//! # Error Types for Payment Escrow
//!
//! Every variant carries a unique discriminant so off-chain indexers can map
//! escrow failures to stable exit codes.

use soroban_sdk::contracterror;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// Contract has already been initialized.
    AlreadyInitialized = 1,
    /// Caller is not authorized for this operation.
    Unauthorized = 2,
    /// Escrow record not found for the given (task_id, node_id) pair.
    NotFound = 3,
    /// An escrow already exists for the given (task_id, node_id) pair.
    AlreadyLocked = 4,
    /// Lock amount must be greater than zero.
    InvalidAmount = 5,
    /// Timeout ledger is in the past.
    InvalidTimeout = 6,
    /// Escrow has already been released.
    AlreadyReleased = 7,
    /// Escrow is disputed; settle through dispute_resolution.
    EscrowDisputed = 8,
    /// Escrow has already expired and refunded.
    AlreadyExpired = 9,
    /// Escrow expired; release is no longer permitted.
    EscrowExpired = 10,
    /// Timeout has not been reached yet.
    NotYetExpired = 11,
    /// Escrow is already disputed.
    AlreadyDisputed = 12,
    /// Contract has not been initialized yet.
    NotInitialized = 13,
    /// Treasury address has not been set.
    TreasuryNotConfigured = 14,
    /// Fee basis points exceed 10_000.
    InvalidFeeBps = 15,
    /// Escrow was already released or refunded.
    EscrowAlreadyResolved = 16,
    /// Refund caller/submitter pair does not match the escrow record.
    EscrowMismatch = 17,
    /// Escrow carries no custodied token funds.
    EscrowNotFunded = 18,
    /// Release/refund attempted within the two-ledger lock window.
    MinimumLockPeriodNotMet = 19,
    /// Platform fee collection returned an unexpected settlement.
    InvalidFeeCollection = 20,
    /// Contract is paused; new locks are rejected.
    ContractPaused = 21,
    /// Escrow already settled for legacy single-node callers.
    AlreadySettled = 22,
}

impl Error {
    /// Recover the typed variant from a raw error code.
    pub fn from_code(code: u32) -> Option<Self> {
        match code {
            1 => Some(Error::AlreadyInitialized),
            2 => Some(Error::Unauthorized),
            3 => Some(Error::NotFound),
            4 => Some(Error::AlreadyLocked),
            5 => Some(Error::InvalidAmount),
            6 => Some(Error::InvalidTimeout),
            7 => Some(Error::AlreadyReleased),
            8 => Some(Error::EscrowDisputed),
            9 => Some(Error::AlreadyExpired),
            10 => Some(Error::EscrowExpired),
            11 => Some(Error::NotYetExpired),
            12 => Some(Error::AlreadyDisputed),
            13 => Some(Error::NotInitialized),
            14 => Some(Error::TreasuryNotConfigured),
            15 => Some(Error::InvalidFeeBps),
            16 => Some(Error::EscrowAlreadyResolved),
            17 => Some(Error::EscrowMismatch),
            18 => Some(Error::EscrowNotFunded),
            19 => Some(Error::MinimumLockPeriodNotMet),
            20 => Some(Error::InvalidFeeCollection),
            21 => Some(Error::ContractPaused),
            22 => Some(Error::AlreadySettled),
            _ => None,
        }
    }
}
