//! Types for the payment escrow contract.

use soroban_sdk::{contracttype, Address, Symbol};

/// Lifecycle state of an escrow record.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum EscrowState {
    /// Funds are locked; waiting for task completion or timeout.
    Active,
    /// Funds have been released to the agent by the coordinator.
    Released,
    /// A dispute was raised; funds are held pending resolution.
    Disputed,
    /// Timeout elapsed with no release or dispute; funds returned to submitter.
    Expired,
}

/// Status of an escrow record.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum EscrowStatus {
    /// Funds are locked and awaiting settlement.
    Locked,
    /// Funds have been released to the agent.
    Released,
    /// Funds have been refunded to the submitter.
    Refunded,
}

/// Escrow record for one (task_id, node_id) pair.
///
/// The legacy single-node API (`lock`/`release`/`refund_legacy`) stores its
/// records under the `node_id` symbol `main`, so both API families share this
/// shape.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EscrowRecord {
    /// Amount locked (in stroops).
    pub amount: i128,
    /// Address of the submitter (receives refunds).
    pub submitter: Address,
    /// Address of the agent (receives release payments).
    pub agent: Address,
    /// Ledger timestamp at which this escrow was locked.
    pub locked_at: u64,
    /// Ledger sequence at which this escrow was locked.
    pub lock_ledger: u32,
    /// Ledger timestamp after which this escrow auto-refunds.
    pub expires_at: u64,
    /// Current lifecycle status.
    pub status: EscrowStatus,
}

/// Detected when settlement is attempted within the two-ledger lock window.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FlashLoanAttemptDetected {
    pub escrow_id: (Symbol, Symbol),
    pub lock_ledger: u32,
    pub attempted_release_ledger: u32,
}

// ─── Event payloads ──────────────────────────────────────────────────────────

/// Emitted by `create_escrow`.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct EscrowCreatedEvent {
    pub task_id: Symbol,
    pub coordinator: Address,
    pub agent: Address,
    pub amount: i128,
    pub timeout_ledger: u32,
}

/// Emitted by `release_escrow`.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct EscrowReleasedEvent {
    pub task_id: Symbol,
    pub agent: Address,
    pub amount: i128,
}

/// Emitted by `dispute_escrow`.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct EscrowDisputedEvent {
    pub task_id: Symbol,
    pub caller: Address,
    pub dispute_hold_until: u32,
}

/// Emitted by `expire_escrow`.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct EscrowExpiredEvent {
    pub task_id: Symbol,
    pub coordinator: Address,
    pub amount: i128,
}

/// Emitted by `lock` (legacy single-node API).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FundsLockedEvent {
    pub task_id: Symbol,
    pub submitter: Address,
    pub amount: i128,
}

/// Emitted by `release` (legacy single-node API).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FundsReleasedEvent {
    pub task_id: Symbol,
    pub agent: Address,
    pub amount: i128,
}

/// Emitted by `refund_legacy` (legacy single-node API).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FundsRefundedEvent {
    pub task_id: Symbol,
    pub submitter: Address,
    pub amount: i128,
}

/// Emitted by `pause`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PauseActivatedEvent {
    pub caller: Address,
}

/// Emitted by `unpause`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PauseLiftedEvent {
    pub caller: Address,
}

/// Emitted when a platform fee is collected on release.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PlatformFeeCollectedEvent {
    pub task_id: Symbol,
    pub agent_id: Address,
    pub fee_amount: i128,
    pub treasury_address: Address,
    pub ledger: u32,
}

/// Emitted when the authorized coordinator address is set or rotated.
///
/// topic: `("escrow", "coord_upd")`
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CoordinatorUpdatedEvent {
    /// Previous coordinator address; equals the new one on first assignment.
    pub old_coordinator: Address,
    /// Newly authorized coordinator address.
    pub new_coordinator: Address,
    /// Ledger sequence of the change.
    pub ledger: u32,
}
