//! Shared types for the task store contract.

use soroban_sdk::{contracterror, contracttype, Address, Bytes, BytesN, String, Symbol, Vec};

/// Default task retention in days.
pub const DEFAULT_TTL_DAYS: u32 = 14;
/// Maximum task retention in days.
pub const MAX_TTL_DAYS: u32 = 30;
/// Upper bound on the compressed DAG payload in bytes.
pub const MAX_COMPRESSED_DAG_BYTES: u32 = 4 * 1024;
/// Ledgers per day at ~5s per ledger close.
pub const LEDGERS_PER_DAY: u32 = 17_280;

/// TTL extension applied to a task record when it reaches the `Completed`
/// terminal state (365 days expressed in ledgers).
pub const COMPLETION_TTL_DAYS: u32 = 365;

/// TTL extension applied to a task record when it reaches the `Failed`
/// terminal state (30 days expressed in ledgers, for evidence retention).
pub const FAILURE_TTL_DAYS: u32 = 30;

/// Schema version stamped on every task lifecycle event payload (see
/// `docs/TASK_STORE_EVENTS.md`). Bump only for a breaking payload
/// change; additive fields do not require a bump.
pub const TASK_LIFECYCLE_EVENT_VERSION: u32 = 1;

/// Schema version stamped on every task configuration event payload
/// (`CoordinatorSetEvent`, `CoordinatorUpdatedEvent`, `OracleManagerSetEvent`,
/// `ContractUpgradedEvent`).
pub const TASK_CONFIG_EVENT_VERSION: u32 = 1;

/// Task lifecycle status.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum TaskStatus {
    Pending = 0,
    Running = 1,
    Completed = 2,
    Failed = 3,
    Verified = 4,
    Assigned = 5,
    SLAViolated = 6,
}

/// SLA evaluation outcome.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SlaStatus {
    Ok,
    Violated,
}

/// Reason codes applied when an SLA settlement is enforced.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum PenaltyReason {
    SLABreach,
}

/// Cross-contract identifiers bound to a task's SLA settlement.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SlaSettlement {
    pub escrow_task: Symbol,
    pub escrow_node: Symbol,
    pub agent: Address,
    pub agent_id: Symbol,
}

/// Emitted when an SLA violation is enforced on-chain.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SlaViolatedEvent {
    pub task_id: BytesN<32>,
    pub agent_id: Symbol,
    pub deadline: u64,
    pub penalty: PenaltyReason,
}

/// Stored state for a single task.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TaskMetadata {
    pub task_id: BytesN<32>,
    pub prompt_hash: BytesN<32>,
    pub assigned_agents: Vec<Address>,
    pub compressed_dag: Bytes,
    pub status: TaskStatus,
    pub created_at: u64,
    /// Zero for tasks without an SLA.
    pub sla_deadline: u64,
    pub expires_at: u64,
    /// Oracle-quoted price in stroops, stamped at creation.
    pub quoted_price_stroops: Option<i128>,
    /// Asset pair used to fetch the quoted price (e.g. `XLM_USD`).
    pub price_pair: Option<Symbol>,
    /// Task maximum budget.
    pub max_budget: Option<i128>,
    /// Task minimum acceptable reserve price.
    pub reserve_price: Option<i128>,
}

/// Recorded outcome of on-chain weighted task assignment.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TaskAssignmentRecord {
    pub winning_agent: Address,
    pub selection_weights: Vec<u32>,
    pub selection_seed: u32,
}

/// Per-task result metadata stored independently of `TaskMetadata`.
#[contracttype]
#[derive(Clone)]
pub(crate) struct TaskResult {
    pub assignee: Address,
    pub result_hash: Option<BytesN<32>>,
}

/// Storage key discriminants.
#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    /// Admin address — the only address permitted to call admin functions.
    Admin,
    /// Current contract version string.
    Version,
    /// Per-task metadata keyed by task ID.
    Task(BytesN<32>),
    /// Per-task committed result.
    TaskResult(BytesN<32>),
    /// Submitter that created a task.
    TaskCreator(BytesN<32>),
    /// Recorded weighted assignment result.
    TaskAssignment(BytesN<32>),
    /// Bound SLA settlement identifiers.
    SlaSettlement(BytesN<32>),
    /// Coordinator address — the only address permitted to call coordinator
    /// functions such as `assign_task`, `release_funds`, and `fail_task`.
    Coordinator,
    /// Optional OracleManager contract address used to resolve quoted prices.
    OracleManager,
    /// Optional reputation contract address.
    ReputationContract,
    /// Cross-contract authorization registry.
    AuthRegistry,
    /// Payment escrow contract address used for SLA refunds.
    PaymentEscrow,
    /// Submitted batch commitment root.
    BatchRoot(Bytes),
    /// Verified task inclusion within a batch.
    VerifiedBatchTask(Bytes, Bytes),
    OutputHash(BytesN<32>),
}

/// Emitted exactly once per successful `store_task_metadata` call.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TaskCreatedEvent {
    pub version: u32,
    pub task_id: BytesN<32>,
    pub prompt_hash: BytesN<32>,
    pub assigned_agents: Vec<Address>,
    pub created_at: u64,
    pub expires_at: u64,
    /// Oracle-quoted price in stroops at the moment of task creation.
    pub quoted_price_stroops: Option<i128>,
}

/// Emitted for a successful non-terminal status transition.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TaskUpdatedEvent {
    pub version: u32,
    pub task_id: BytesN<32>,
    pub agent: Address,
    pub old_status: TaskStatus,
    pub new_status: TaskStatus,
    pub updated_at: u64,
}

/// Emitted for a successful transition into a terminal status.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TaskFinalizedEvent {
    pub version: u32,
    pub task_id: BytesN<32>,
    pub agent: Address,
    pub old_status: TaskStatus,
    pub final_status: TaskStatus,
    pub finalized_at: u64,
}

/// Emitted when a task is assigned via weighted selection.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TaskAssignedEvent {
    pub version: u32,
    pub task_id: BytesN<32>,
    pub agent: Address,
    pub weight: u32,
    pub seed: u32,
    pub ledger: u32,
}

/// Emitted when a committed result is revealed and verified.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ResultVerifiedEvent {
    pub version: u32,
    pub task_id: BytesN<32>,
    pub assignee: Address,
    pub verified_at: u64,
}

/// Emitted when the admin upgrades the task store Wasm.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ContractUpgradedEvent {
    pub version: u32,
    pub old_version: String,
    pub new_version: String,
    pub new_wasm_hash: BytesN<32>,
    pub admin: Address,
    pub ledger_sequence: u32,
}

/// Emitted when the admin sets a new OracleManager address.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OracleManagerSetEvent {
    /// Schema version of this event payload.
    pub version: u32,
    /// The new OracleManager contract address; `None` means it was cleared.
    pub oracle_manager: Option<Address>,
}

/// Emitted when the admin sets or rotates the coordinator address.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CoordinatorSetEvent {
    /// Schema version of this event payload.
    pub version: u32,
    /// The new coordinator address.
    pub coordinator: Address,
}

/// Emitted whenever the authorized coordinator address changes, alongside
/// `CoordinatorSetEvent`, so indexers can track rotations (issue #1040).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CoordinatorUpdatedEvent {
    /// Schema version of this event payload.
    pub version: u32,
    /// Previous coordinator address; `None` on first assignment.
    pub old_coordinator: Option<Address>,
    /// Newly authorized coordinator address.
    pub new_coordinator: Address,
    /// Ledger sequence of the change.
    pub ledger: u32,
}

/// Immutable batch commitment submitted by the admin.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BatchRootSubmitted {
    pub batch_id: Bytes,
    pub merkle_root: BytesN<32>,
    pub task_count: u32,
}

/// Emitted when a task result is verified inside a committed batch.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TaskVerifiedInBatch {
    pub batch_id: Bytes,
    pub task_id: Bytes,
    pub result_hash: BytesN<32>,
}

/// Task store error discriminants.
#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    NotFound = 1,
    AlreadyExists = 2,
    NoAssignedAgents = 3,
    DuplicateAgent = 4,
    InvalidDag = 5,
    InvalidTtl = 6,
    NotAssignedAgent = 7,
    InvalidStatusTransition = 8,
    Expired = 9,
    AlreadyInitialized = 10,
    NotInitialized = 11,
    Unauthorized = 12,
    UpgradeFailed = 13,
    OraclePriceUnavailable = 14,
    MissingPricePair = 15,
    /// No coordinator has been configured yet via `set_coordinator`.
    CoordinatorNotSet = 16,
    /// The coordinator cannot assign a task to itself.
    SelfAssignmentNotAllowed = 17,
    /// Task must be in `Completed` status before funds can be released.
    TaskNotCompleted = 18,
    /// Candidates list for assignment cannot be empty.
    EmptyCandidates = 19,
    TaskAlreadyResolved = 20,
    InvalidSlaDeadline = 21,
    SlaAlreadySet = 22,
    SlaNotViolated = 23,
    SlaSettlementMissing = 24,
    SlaContractsNotConfigured = 25,
    DeadlineExpired = 26,
    ResultHashMismatch = 27,
    ResultAlreadyCommitted = 28,
    BatchSizeExceeded = 29,
    InvalidBatchSize = 30,
    InvalidMerkleProof = 31,
    AlreadyVerified = 32,
    OutputAlreadyCommitted = 33,
    OutputHashNotFound = 34,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BatchRootSubmitted {
    pub batch_id: Bytes,
    pub merkle_root: BytesN<32>,
    pub task_count: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TaskVerifiedInBatch {
    pub batch_id: Bytes,
    pub task_id: Bytes,
    pub result_hash: BytesN<32>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ContractUpgradedEvent {
    pub version: u32,
    pub old_version: String,
    pub new_version: String,
    pub new_wasm_hash: BytesN<32>,
    pub admin: Address,
    pub ledger_sequence: u32,
}

/// Emitted once per successful `commit_output` call, under topics
/// `(task_meta, output_committed)`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OutputCommittedEvent {
    pub version: u32,
    pub task_id: BytesN<32>,
    pub output_hash: BytesN<32>,
    pub agent: Address,
    pub committed_at: u64,
}

/// Emitted after a task's persistent storage TTL is extended when it reaches
/// a terminal state (`Completed` or `Failed`), under topics
/// `(task_meta, ttl_ext)`.
///
/// `new_expiry_ledger` is the ledger sequence number at which the entry will
/// expire (i.e. `current_ledger + extension_ledgers`).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TaskTTLExtended {
    pub version: u32,
    pub task_id: BytesN<32>,
    pub new_expiry_ledger: u32,
}
