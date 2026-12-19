//! # Namespaced Contract Error Codes
//!
//! Every ai-net Soroban contract shares this single error enum so that numeric
//! codes are **unique across the whole protocol**. Off-chain clients can map a
//! raw `u32` code to its originating contract without needing extra metadata.
//!
//! ## Code Ranges
//!
//! | Namespace       | Range   | Contract(s)                     |
//! |-----------------|---------|----------------------------------|
//! | REGISTRY_1xx    | 100–199 | `agent_registry`                |
//! | ESCROW_2xx      | 200–299 | `payment_escrow`                |
//! | TASK_3xx        | 300–399 | `task_store`                    |
//! | GOVERNANCE_4xx  | 400–499 | `agent_governance`              |
//! | DISPUTE_5xx     | 500–599 | `dispute_resolution`            |
//! | REPUTATION_6xx  | 600–699 | `reputation`                    |
//! | ORACLE_7xx      | 700–799 | `oracle_manager`                |
//! | COMMON_8xx      | 800–899 | shared / multi-contract         |
//!
//! **Never renumber an existing variant** once a contract is deployed on-chain.
//! Add new codes at the end of their range. If a range fills up, allocate a new
//! range in a minor bump and document it here.

use soroban_sdk::contracterror;

/// Namespaced error codes shared across all ai-net smart contracts.
///
/// Each variant's numeric code is unique within the protocol; callers can
/// determine the originating contract from the range the code falls in.
#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum ContractError {
    // ── REGISTRY_1xx — agent_registry ────────────────────────────────────────
    /// Agent is not registered.
    RegistryAgentNotFound = 100,
    /// Agent is already registered.
    RegistryAgentAlreadyRegistered = 101,
    /// The registry has not been initialized.
    RegistryNotInitialized = 102,
    /// The registry was already initialized.
    RegistryAlreadyInitialized = 103,
    /// The caller is not authorized to perform this registry operation.
    RegistryUnauthorized = 104,
    /// Capability list is empty or contains unsupported entries.
    RegistryInvalidCapabilities = 105,
    /// The declared service endpoint URL is malformed.
    RegistryInvalidEndpoint = 106,
    /// The service price is zero or negative.
    RegistryInvalidPrice = 107,
    /// Maximum number of registered agents reached.
    RegistryCapacityExceeded = 108,
    /// Agent is currently suspended and cannot perform operations.
    RegistryAgentSuspended = 109,

    // ── ESCROW_2xx — payment_escrow ───────────────────────────────────────────
    /// The escrow entry does not exist.
    EscrowNotFound = 200,
    /// An escrow for this task already exists.
    EscrowAlreadyExists = 201,
    /// The escrow has not been initialized.
    EscrowNotInitialized = 202,
    /// The escrow was already initialized.
    EscrowAlreadyInitialized = 203,
    /// The caller is not authorized for this escrow operation.
    EscrowUnauthorized = 204,
    /// The escrow is already settled (released or refunded).
    EscrowAlreadySettled = 205,
    /// The escrow amount is zero or negative.
    EscrowInvalidAmount = 206,
    /// The escrow is in the wrong state for this operation.
    EscrowInvalidState = 207,
    /// The token asset for this escrow is not supported.
    EscrowUnsupportedToken = 208,
    /// The escrow is paused.
    EscrowPaused = 209,

    // ── TASK_3xx — task_store ────────────────────────────────────────────────
    /// The task does not exist.
    TaskNotFound = 300,
    /// A task with this ID already exists.
    TaskAlreadyExists = 301,
    /// The task has no assigned agents.
    TaskNoAssignedAgents = 302,
    /// The agent list contains duplicates.
    TaskDuplicateAgent = 303,
    /// The compressed DAG is empty or exceeds the size limit.
    TaskInvalidDag = 304,
    /// The TTL value is out of the allowed range.
    TaskInvalidTtl = 305,
    /// The caller is not an assigned agent for this task.
    TaskNotAssignedAgent = 306,
    /// The requested status transition is not permitted.
    TaskInvalidStatusTransition = 307,
    /// The task has expired.
    TaskExpired = 308,
    /// The task store has not been initialized.
    TaskNotInitialized = 309,
    /// The task store was already initialized.
    TaskAlreadyInitialized = 310,
    /// The caller is not authorized.
    TaskUnauthorized = 311,
    /// No coordinator has been configured.
    TaskCoordinatorNotSet = 312,
    /// The coordinator cannot assign the task to itself.
    TaskSelfAssignmentNotAllowed = 313,
    /// The task must be in Completed status before funds can be released.
    TaskNotCompleted = 314,
    /// Candidates list for assignment cannot be empty.
    TaskEmptyCandidates = 315,
    /// The task is already in a terminal state.
    TaskAlreadyResolved = 316,
    /// The SLA deadline is invalid.
    TaskInvalidSlaDeadline = 317,
    /// An SLA deadline has already been set for this task.
    TaskSlaAlreadySet = 318,
    /// The SLA has not been violated.
    TaskSlaNotViolated = 319,
    /// The SLA settlement record is missing.
    TaskSlaSettlementMissing = 320,
    /// The SLA contracts are not configured.
    TaskSlaContractsNotConfigured = 321,
    /// An output hash has already been committed for this task.
    TaskOutputAlreadyCommitted = 322,
    /// No output hash has been committed for this task.
    TaskOutputHashNotFound = 323,
    /// The output hash does not match the commitment.
    TaskResultHashMismatch = 324,

    // ── GOVERNANCE_4xx — agent_governance ────────────────────────────────────
    /// The referenced proposal, vote, or agent does not exist.
    GovernanceNotFound = 400,
    /// The caller is not authorized.
    GovernanceUnauthorized = 401,
    /// The governance contract has already been initialized.
    GovernanceAlreadyInitialized = 402,
    /// The governance contract has not been initialized.
    GovernanceNotInitialized = 403,
    /// The caller is not a registered agent.
    GovernanceAgentNotRegistered = 404,
    /// The agent is already registered.
    GovernanceAgentAlreadyRegistered = 405,
    /// Reputation score is outside the accepted range.
    GovernanceInvalidReputation = 406,
    /// Voting power is out of the valid range.
    GovernanceInvalidVotingPower = 407,
    /// Proposal metadata is empty.
    GovernanceEmptyMetadata = 408,
    /// Voting period is outside the allowed range.
    GovernanceInvalidPeriod = 409,
    /// The agent has already voted on this proposal.
    GovernanceAlreadyVoted = 410,
    /// Voting is not active for this proposal.
    GovernanceVotingClosed = 411,
    /// The proposal has already been executed.
    GovernanceAlreadyExecuted = 412,
    /// Quorum has not been reached.
    GovernanceQuorumNotReached = 413,
    /// The proposal has not passed.
    GovernanceProposalNotPassed = 414,
    /// The voting deadline has not elapsed.
    GovernanceDeadlineNotElapsed = 415,

    // ── DISPUTE_5xx — dispute_resolution ────────────────────────────────────
    /// The contract has not been initialized.
    DisputeNotInitialized = 500,
    /// The contract is paused.
    DisputeContractPaused = 501,
    /// The record already exists.
    DisputeAlreadyExists = 502,
    /// The record was not found.
    DisputeNotFound = 503,
    /// The caller is not authorized.
    DisputeUnauthorized = 504,
    /// The caller is not a configured arbiter.
    DisputeNotArbiter = 505,
    /// The arbiter has already voted on this dispute.
    DisputeAlreadyVoted = 506,
    /// Voting period is still active or has expired.
    DisputeVotingPeriodActive = 507,
    /// The dispute is already resolved.
    DisputeAlreadyResolved = 508,
    /// The dispute was raised outside the 24-hour window.
    DisputeRaisedTooLate = 509,
    /// No arbiters are configured.
    DisputeNoArbiters = 510,
    /// Insufficient votes to resolve.
    DisputeInsufficientVotes = 511,

    // ── REPUTATION_6xx — reputation ──────────────────────────────────────────
    /// The agent's reputation record does not exist.
    ReputationNotFound = 600,
    /// A reputation record for this agent already exists.
    ReputationAlreadyExists = 601,
    /// The contract has not been initialized.
    ReputationNotInitialized = 602,
    /// The contract was already initialized.
    ReputationAlreadyInitialized = 603,
    /// The caller is not authorized for this reputation operation.
    ReputationUnauthorized = 604,
    /// The reputation score is out of the valid range.
    ReputationInvalidScore = 605,
    /// The vesting schedule is invalid.
    ReputationInvalidVestingSchedule = 606,

    // ── ORACLE_7xx — oracle_manager ──────────────────────────────────────────
    /// The oracle price feed is unavailable.
    OraclePriceUnavailable = 700,
    /// No price pair was supplied when an oracle is configured.
    OracleMissingPricePair = 701,
    /// The oracle feed data is stale beyond the acceptable threshold.
    OracleStaleFeed = 702,
    /// The oracle manager has not been initialized.
    OracleNotInitialized = 703,
    /// The oracle manager was already initialized.
    OracleAlreadyInitialized = 704,
    /// The caller is not authorized.
    OracleUnauthorized = 705,
    /// The price pair is not supported by this oracle.
    OracleUnsupportedPair = 706,

    // ── COMMON_8xx — shared / multi-contract ─────────────────────────────────
    /// A generic "not found" error used when no domain-specific code applies.
    CommonNotFound = 800,
    /// A generic "already exists" error.
    CommonAlreadyExists = 801,
    /// A generic "not authorized" error.
    CommonUnauthorized = 802,
    /// The contract is paused and cannot process requests.
    CommonContractPaused = 803,
    /// An arithmetic overflow occurred.
    CommonOverflow = 804,
    /// The supplied value is out of the allowed range.
    CommonInvalidValue = 805,
    /// An upgrade operation failed.
    CommonUpgradeFailed = 806,
}
