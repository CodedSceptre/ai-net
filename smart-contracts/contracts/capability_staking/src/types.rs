//! Shared data types for the capability staking contract.

use soroban_sdk::{contracttype, Address};

/// An active delegation of stake from a delegator to a delegatee pool.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DelegationRecord {
    /// Wallet whose stake is attributed to the delegatee.
    pub delegator: Address,
    /// Attributed amount in stroops.
    pub amount: i128,
    /// Ledger timestamp at which the delegation was created or topped up.
    pub delegated_at: u64,
}

/// A delegation that entered the cooldown window before funds are returned.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PendingUndelegation {
    /// Wallet revoking its delegation.
    pub delegator: Address,
    /// Amount waiting for the cooldown to elapse.
    pub amount: i128,
    /// Ledger timestamp after which the delegator may claim the funds.
    pub claimable_at: u64,
}

/// Emitted when stake attribution moves from a delegator to a delegatee.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StakeDelegated {
    pub delegator: Address,
    pub delegatee: Address,
    pub amount: i128,
}

/// Emitted when a delegator revokes a delegation and starts the cooldown.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DelegationRevoked {
    pub delegator: Address,
    pub delegatee: Address,
    pub amount: i128,
    pub claimable_at: u64,
}

/// Emitted when unbonding of delegated (or own) stake is initiated.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct UndelegationInitiated {
    pub delegator: Address,
    pub delegatee: Address,
    pub amount: i128,
    pub claimable_at: u64,
}
