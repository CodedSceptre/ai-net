#![no_std]
#![allow(clippy::too_many_arguments)]

//! # Capability Staking Contract
//!
//! On-chain staking for agent capabilities on the ai-net Stellar network.
//! Agents stake token-backed bonds against individual capabilities to signal
//! commitment and gain listing eligibility. Bonds pass through a 7-day
//! unbonding period before being claimable and can be slashed by the admin or
//! the dispute_resolution contract, with slashed funds routed to a treasury.
//!
//! ## Delegation (issue #1036)
//!
//! Agent operators running multiple agents no longer need to stake separately
//! for each one. Any wallet funds its own stake with `fund_stake` and attributes
//! it to a registered agent owner's pool with `delegate_stake`. Delegated stake
//! counts toward the delegatee's bond (`is_sufficiently_staked` includes the
//! delegatee's effective stake), so pooled staking unlocks listing eligibility
//! without moving tokens per agent.
//!
//! Delegations are revocable by the delegator at any time via
//! `revoke_delegation` (or `undelegate_stake` for partial amounts). Revocation
//! starts a 48-hour cooldown; `claim_undelegated` returns the funds afterwards.
//! A delegator may hold active delegations to at most 20 distinct delegatees,
//! and a single delegatee pool tracks at most 20 active delegators so the
//! on-chain footprint stays bounded.
//!
//! ## Storage Layout
//!
//! | Key                                | Type                   | Scope      |
//! |------------------------------------|------------------------|------------|
//! | `Admin`                            | `Address`              | Instance   |
//! | `TreasuryAddress`                  | `Address`              | Instance   |
//! | `TokenContract`                    | `Address`              | Instance   |
//! | `Registry`                         | `Address`              | Instance   |
//! | `MinStakePerCapability(cap)`       | `i128`                 | Persistent |
//! | `StakeRecord(agent, cap)`          | `StakeRecord`          | Persistent |
//! | `UnbondingRecord(agent, cap)`      | `UnbondingRecord`      | Persistent |
//! | `OwnStake(wallet)`                 | `i128`                 | Persistent |
//! | `Delegations(delegatee)`           | `Vec<DelegationRecord>`| Persistent |
//! | `PendingUndelegations(delegatee)`   | `Vec<PendingUndelegation>` | Persistent |

mod types;

pub use types::{
    DelegationRecord, DelegationRevoked, PendingUndelegation, StakeDelegated, UndelegationInitiated,
};

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, symbol_short, token, Address, Bytes, Env,
    IntoVal, Map, Symbol, Vec,
};

// ─── Constants ───────────────────────────────────────────────────────────────

/// 7 days at ~5s per ledger: 7 * 24 * 3600 / 5 = 120_960 ledgers.
pub const UNBONDING_PERIOD_LEDGERS: u32 = 120_960;

/// 30 ledger-days blacklist period: 30 * 24 * 3600 / 5 = 518_400 ledgers.
pub const BLACKLIST_PERIOD_LEDGERS: u32 = 518_400;

/// Default minimum stake per capability: 10 XLM in stroops.
pub const DEFAULT_MIN_STAKE_STROOPS: i128 = 100_000_000;

/// Cooldown before revoked delegated stake is returned: 48 hours.
pub const DELEGATION_COOLDOWN_SECS: u64 = 48 * 60 * 60;

/// Maximum distinct delegatees a single delegator may delegate to.
pub const MAX_DELEGATEES_PER_DELEGATOR: u32 = 20;

/// Maximum active delegators tracked per delegatee pool.
pub const MAX_DELEGATORS_PER_DELEGATEE: u32 = 20;

/// TTL threshold (ledgers remaining) below which storage is extended.
const TTL_THRESHOLD: u32 = 100_000;

/// Target TTL after extension (~31 days at 5s per ledger).
const TTL_EXTEND_TO: u32 = 535_680;

/// Upper bound on simultaneously reward-eligible custody bonds.
const MAX_REWARD_BONDS: u32 = 32;

/// Basis-point scale used for uptime factors and fee maths.
const BPS_SCALE: i128 = 10_000;

/// Rolling checkpoints kept per wallet for voting-power lookups.
const MAX_STAKE_CHECKPOINTS: u32 = 100;

// ─── Storage Keys ────────────────────────────────────────────────────────────

/// Storage key discriminants for all on-chain state.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    AuthRegistry,
    Admin,
    TreasuryAddress,
    DisputeResolutionContract,
    TokenContract,
    Registry,
    VotingStakeEnabled,
    RewardSources,
    RewardRemainder,
    ActiveRewardBonds,
    TotalStakeHistory,
    MinStakePerCapability(Symbol),
    StakeRecord(Symbol, Symbol),
    UnbondingRecord(Symbol, Symbol),
    ActiveBondOwner(Symbol, Symbol),
    ActiveBondId(Address, Symbol),
    UnbondingOwner(Symbol, Symbol),
    CustodialBond(Symbol, Symbol),
    StakeHistory(Address),
    SlashHistory(Address),
    Blacklist(Address),
    RegisteredAgent(Address),
    OwnStake(Address),
    Delegations(Address),
    PendingUndelegations(Address),
    DelegateeCount(Address),
    ClaimableRewards(Address),
    AddressStakeRecord(Address, Bytes),
}

// ─── Data Types ──────────────────────────────────────────────────────────────

/// A single voting-power checkpoint for a wallet.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StakeCheckpoint {
    pub ledger: u32,
    pub balance: i128,
}

/// Active stake bond keyed by (agent_id, capability).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StakeRecord {
    pub agent_id: Symbol,
    pub capability: Symbol,
    pub amount_stroops: i128,
    pub staked_at: u64,
    pub unbonding_since: Option<u64>,
}

/// Unbonding record created when a bond enters its waiting period.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct UnbondingRecord {
    pub agent_id: Symbol,
    pub capability: Symbol,
    pub amount_stroops: i128,
    pub unbonding_since: u64,
    pub claimable_at: u64,
}

/// Address-keyed stake record used by the dispute_resolution slash paths.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AddressStakeRecord {
    pub agent_id: Address,
    pub capability: Bytes,
    pub amount_stroops: i128,
    pub staked_at: u32,
}

/// Reason codes for the reason-based slash function.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum SlashReason {
    TaskFailure,
    SLABreach,
    FraudProven,
}

/// A single slash history entry stored per agent.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SlashRecord {
    pub reason: SlashReason,
    pub amount_slashed: i128,
    pub remaining_stake: i128,
    pub timestamp_ledger: u32,
}

// ─── Event Payloads ──────────────────────────────────────────────────────────

/// Emitted by `stake_bond`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BondStakedEvent {
    pub agent_id: Symbol,
    pub capability: Symbol,
    pub amount_stroops: i128,
}

/// Emitted by `unstake_bond`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BondUnstakedEvent {
    pub agent_id: Symbol,
    pub capability: Symbol,
    pub amount_stroops: i128,
    pub claimable_at: u64,
}

/// Emitted by `claim_unbonded`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BondClaimedEvent {
    pub agent_id: Symbol,
    pub capability: Symbol,
    pub amount_stroops: i128,
}

/// Emitted by `slash_bond`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BondSlashedEvent {
    pub agent_id: Symbol,
    pub reason: Symbol,
    pub amount_stroops: i128,
    pub treasury: Address,
}

/// Emitted by `slash`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CapabilitySlashedEvent {
    pub agent_id: Address,
    pub capability: Bytes,
    pub slash_amount: i128,
    pub remaining_stake: i128,
    pub ledger: u32,
}

/// Emitted by `slash_by_reason`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SlashAppliedEvent {
    pub agent_id: Address,
    pub reason: SlashReason,
    pub amount_slashed: i128,
    pub new_stake_balance: i128,
}

// ─── Errors ──────────────────────────────────────────────────────────────────

/// Contract error discriminants.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, Ord, PartialOrd)]
#[repr(u32)]
pub enum Error {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    StakeBelowMinimum = 3,
    StakeNotFound = 4,
    UnbondingNotFound = 5,
    UnbondingPeriodNotElapsed = 6,
    Unauthorized = 7,
    CallerNotDisputeResolution = 8,
    InvalidSlashAmount = 9,
    AgentBlacklisted = 10,
    InvalidDelegation = 11,
    UnknownDelegatee = 12,
    DelegatorLimitReached = 13,
    UnbondingPeriodActive = 14,
    PendingUndelegationExists = 15,
    ArithmeticOverflow = 16,
    DelegateeLimitReached = 17,
    InvalidRewardPool = 18,
    RewardSourcesMissing = 19,
    InvalidUptimeFactor = 20,
    RewardOverflow = 21,
    SlashPercentageMismatch = 22,
    AddressStakeNotFound = 23,
    DelegationNotFound = 24,
}

// ─── Internal Helpers ────────────────────────────────────────────────────────

fn extend_instance_ttl(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn extend_persistent_ttl(env: &Env, key: &DataKey) {
    if env.storage().persistent().has(key) {
        env.storage()
            .persistent()
            .extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }
}

fn save<T: soroban_sdk::IntoVal<Env, soroban_sdk::Val>>(env: &Env, key: &DataKey, value: &T) {
    env.storage().persistent().set(key, value);
    extend_persistent_ttl(env, key);
}

fn append_checkpoint(history: &mut Vec<StakeCheckpoint>, ledger: u32, delta: i128) {
    let last = history
        .len()
        .checked_sub(1)
        .and_then(|index| history.get(index));
    let balance = last
        .as_ref()
        .map_or(0, |entry| entry.balance)
        .saturating_add(delta);
    let entry = StakeCheckpoint { ledger, balance };
    if last.is_some_and(|latest| latest.ledger == ledger) {
        let index = history.len().saturating_sub(1);
        history.set(index, entry);
    } else {
        if history.len() == MAX_STAKE_CHECKPOINTS {
            history.pop_front();
        }
        history.push_back(entry);
    }
}

fn record_stake_change(env: &Env, owner: &Address, delta: i128) {
    let history_key = DataKey::StakeHistory(owner.clone());
    let storage = env.storage().persistent();
    let mut history: Vec<StakeCheckpoint> =
        storage.get(&history_key).unwrap_or_else(|| Vec::new(env));
    let instance = env.storage().instance();
    let mut total: Vec<StakeCheckpoint> = instance
        .get(&DataKey::TotalStakeHistory)
        .unwrap_or_else(|| Vec::new(env));
    // Balances entering the next ledger are the ones a proposal may rely on.
    let effective_ledger = env.ledger().sequence().saturating_add(1);
    append_checkpoint(&mut history, effective_ledger, delta);
    append_checkpoint(&mut total, effective_ledger, delta);
    storage.set(&history_key, &history);
    extend_persistent_ttl(env, &history_key);
    instance.set(&DataKey::TotalStakeHistory, &total);
}

fn balance_at(history: &Vec<StakeCheckpoint>, ledger: u32) -> i128 {
    let mut low: u32 = 0;
    let mut high = history.len();
    while low < high {
        let mid = low + (high - low) / 2;
        if history.get(mid).unwrap().ledger <= ledger {
            low = mid + 1;
        } else {
            high = mid;
        }
    }
    low.checked_sub(1)
        .and_then(|index| history.get(index))
        .map_or(0, |entry| entry.balance)
}

fn load_admin(env: &Env) -> Address {
    env.storage()
        .instance()
        .get(&DataKey::Admin)
        .unwrap_or_else(|| panic!("not initialized"))
}

fn require_admin(env: &Env) -> Address {
    let admin = load_admin(env);
    admin.require_auth();
    admin
}

fn load_treasury(env: &Env) -> Address {
    env.storage()
        .instance()
        .get(&DataKey::TreasuryAddress)
        .unwrap_or_else(|| panic!("not initialized"))
}

fn load_token(env: &Env) -> Address {
    env.storage()
        .instance()
        .get(&DataKey::TokenContract)
        .unwrap_or_else(|| panic!("token contract not configured"))
}

fn load_dispute_resolution(env: &Env) -> Address {
    env.storage()
        .instance()
        .get(&DataKey::DisputeResolutionContract)
        .unwrap_or_else(|| panic!("dispute_resolution contract not configured"))
}

fn registry_allows(env: &Env, registry: &Address, caller: &Address, function: &str) -> bool {
    env.invoke_contract::<bool>(
        registry,
        &Symbol::new(env, "is_authorized"),
        (
            caller.clone(),
            env.current_contract_address(),
            soroban_sdk::String::from_str(env, function),
        )
            .into_val(env),
    )
}

fn registry_owner(env: &Env, registry: &Address, agent: &Symbol) -> Option<Address> {
    env.invoke_contract::<Option<Address>>(
        registry,
        &Symbol::new(env, "get_agent_owner"),
        (agent.clone(),).into_val(env),
    )
}

fn registered_owner(env: &Env, agent: &Symbol) -> Option<Address> {
    let registry: Option<Address> = env.storage().instance().get(&DataKey::Registry);
    registry.and_then(|registry| registry_owner(env, &registry, agent))
}

fn own_stake(env: &Env, address: &Address) -> i128 {
    let key = DataKey::OwnStake(address.clone());
    extend_persistent_ttl(env, &key);
    env.storage().persistent().get(&key).unwrap_or(0)
}

fn delegations(env: &Env, delegatee: &Address) -> Vec<DelegationRecord> {
    let key = DataKey::Delegations(delegatee.clone());
    extend_persistent_ttl(env, &key);
    env.storage()
        .persistent()
        .get(&key)
        .unwrap_or_else(|| Vec::new(env))
}

fn pending(env: &Env, delegatee: &Address) -> Vec<PendingUndelegation> {
    let key = DataKey::PendingUndelegations(delegatee.clone());
    extend_persistent_ttl(env, &key);
    env.storage()
        .persistent()
        .get(&key)
        .unwrap_or_else(|| Vec::new(env))
}

fn delegatee_count(env: &Env, delegator: &Address) -> u32 {
    let key = DataKey::DelegateeCount(delegator.clone());
    extend_persistent_ttl(env, &key);
    env.storage().persistent().get(&key).unwrap_or(0)
}

fn delegation_total(records: &Vec<DelegationRecord>) -> Result<i128, Error> {
    records.iter().try_fold(0i128, |total, record| {
        total
            .checked_add(record.amount)
            .ok_or(Error::ArithmeticOverflow)
    })
}

fn active_reward_bonds(env: &Env) -> Map<(Symbol, Symbol), i128> {
    let key = DataKey::ActiveRewardBonds;
    extend_persistent_ttl(env, &key);
    env.storage()
        .persistent()
        .get(&key)
        .unwrap_or_else(|| Map::new(env))
}

fn detach_reward_bond(env: &Env, agent_id: &Symbol, capability: &Symbol) {
    let mut bonds = active_reward_bonds(env);
    if bonds
        .remove((agent_id.clone(), capability.clone()))
        .is_some()
    {
        env.storage()
            .persistent()
            .set(&DataKey::ActiveRewardBonds, &bonds);
        extend_persistent_ttl(env, &DataKey::ActiveRewardBonds);
    }
}

fn reward_sources(env: &Env) -> Option<(Address, Address)> {
    env.storage().instance().get(&DataKey::RewardSources)
}

fn require_bond_owner(env: &Env, owner: &Address, agent_id: &Symbol, capability: &Symbol) {
    let key = DataKey::CustodialBond(agent_id.clone(), capability.clone());
    let expected: Option<Address> = env.storage().persistent().get(&key);
    let expected = expected.or_else(|| {
        reward_sources(env).and_then(|(_, registry)| registry_owner(env, &registry, agent_id))
    });
    if (expected.is_some() || reward_sources(env).is_some()) && expected.as_ref() != Some(owner) {
        soroban_sdk::panic_with_error!(env, Error::Unauthorized);
    }
    owner.require_auth();
}

/// Canonical slash percentage for a reason.
fn expected_percentage_for_reason(reason: &SlashReason) -> u32 {
    match reason {
        SlashReason::TaskFailure => 5,
        SlashReason::SLABreach => 25,
        SlashReason::FraudProven => 100,
    }
}

// ─── Contract ────────────────────────────────────────────────────────────────

#[contract]
pub struct CapabilityStakingContract;

#[contractimpl]
impl CapabilityStakingContract {
    // ── Configuration ─────────────────────────────────────────────────────

    /// One-time initialisation of admin, treasury, and token addresses.
    pub fn initialize(env: Env, admin: Address, treasury: Address, token: Address) {
        if env.storage().instance().has(&DataKey::Admin) {
            panic!("already initialized");
        }
        admin.require_auth();
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage()
            .instance()
            .set(&DataKey::TreasuryAddress, &treasury);
        env.storage()
            .instance()
            .set(&DataKey::TokenContract, &token);
        extend_instance_ttl(&env);
    }

    /// Configure the platform authorization registry for privileged calls.
    pub fn set_auth_registry(env: Env, registry: Address) {
        require_admin(&env);
        env.storage()
            .instance()
            .set(&DataKey::AuthRegistry, &registry);
        extend_instance_ttl(&env);
    }

    /// Configure the authoritative agent registry.
    pub fn set_registry(env: Env, registry: Address) {
        require_admin(&env);
        env.storage().instance().set(&DataKey::Registry, &registry);
        extend_instance_ttl(&env);
    }

    /// Configure the only contract permitted to call `slash` / `slash_by_reason`.
    pub fn set_dispute_resolution(env: Env, contract_id: Address) {
        require_admin(&env);
        env.storage()
            .instance()
            .set(&DataKey::DisputeResolutionContract, &contract_id);
        extend_instance_ttl(&env);
    }

    /// Override the minimum stake required for a capability.
    pub fn set_min_stake(env: Env, capability: Symbol, amount: i128) {
        require_admin(&env);
        let key = DataKey::MinStakePerCapability(capability);
        env.storage().persistent().set(&key, &amount);
        extend_persistent_ttl(&env, &key);
        extend_instance_ttl(&env);
    }

    /// Minimum stake for a capability, defaulting to 10 XLM.
    pub fn get_min_stake(env: Env, capability: Symbol) -> i128 {
        extend_instance_ttl(&env);
        env.storage()
            .persistent()
            .get(&DataKey::MinStakePerCapability(capability))
            .unwrap_or(DEFAULT_MIN_STAKE_STROOPS)
    }

    /// Enable token-backed, governance-eligible bonds for new stakes.
    pub fn enable_voting_stake(env: Env) {
        require_admin(&env);
        env.storage()
            .instance()
            .set(&DataKey::VotingStakeEnabled, &true);
        extend_instance_ttl(&env);
    }

    /// Enable platform-funded reward bonds; sources are fixed after setup.
    pub fn configure_rewards(env: Env, platform: Address, registry: Address) -> Result<(), Error> {
        require_admin(&env);
        if reward_sources(&env).is_some() {
            return Err(Error::AlreadyInitialized);
        }
        env.storage()
            .instance()
            .set(&DataKey::RewardSources, &(platform, registry));
        extend_instance_ttl(&env);
        Ok(())
    }

    // ── Voting power ──────────────────────────────────────────────────────

    /// Voting power of a wallet at a past ledger.
    pub fn get_voting_power_at(env: Env, voter: Address, ledger: u32) -> i128 {
        let history: Vec<StakeCheckpoint> = env
            .storage()
            .persistent()
            .get(&DataKey::StakeHistory(voter))
            .unwrap_or_else(|| Vec::new(&env));
        balance_at(&history, ledger)
    }

    /// Total voting power at a past ledger.
    pub fn get_total_voting_power_at(env: Env, ledger: u32) -> i128 {
        let history: Vec<StakeCheckpoint> = env
            .storage()
            .instance()
            .get(&DataKey::TotalStakeHistory)
            .unwrap_or_else(|| Vec::new(&env));
        balance_at(&history, ledger)
    }

    // ── Rewards ───────────────────────────────────────────────────────────

    /// Allocate a platform-funded reward pool across eligible custody bonds.
    pub fn distribute_rewards(env: Env, reward_pool: i128) -> Result<(), Error> {
        let (platform, registry) = reward_sources(&env).ok_or(Error::RewardSourcesMissing)?;
        let admin: Option<Address> = env.invoke_contract(
            &platform,
            &Symbol::new(&env, "get_admin"),
            ().into_val(&env),
        );
        let admin = admin.ok_or(Error::Unauthorized)?;
        admin.require_auth();
        if reward_pool <= 0 || reward_pool > i128::from(i64::MAX) {
            return Err(Error::InvalidRewardPool);
        }

        let bonds = active_reward_bonds(&env);
        let mut stakes = Map::<Symbol, i128>::new(&env);
        let mut total_stake: i128 = 0;
        for ((agent, capability), amount) in bonds.iter() {
            let custody_key = DataKey::CustodialBond(agent.clone(), capability.clone());
            extend_persistent_ttl(
                &env,
                &DataKey::StakeRecord(agent.clone(), capability.clone()),
            );
            extend_persistent_ttl(&env, &custody_key);
            let depositor: Option<Address> = env.storage().persistent().get(&custody_key);
            if depositor.is_some() && depositor == registry_owner(&env, &registry, &agent) {
                total_stake = total_stake
                    .checked_add(amount)
                    .ok_or(Error::RewardOverflow)?;
                stakes.set(agent.clone(), stakes.get(agent).unwrap_or(0) + amount);
            }
        }

        let remainder: i128 = env
            .storage()
            .instance()
            .get(&DataKey::RewardRemainder)
            .unwrap_or(0);
        let available = remainder
            .checked_add(reward_pool)
            .ok_or(Error::RewardOverflow)?;

        let mut rewards = Map::<Address, i128>::new(&env);
        let mut distributed: i128 = 0;
        if total_stake > 0 {
            for (agent, amount) in stakes.iter() {
                let factor: u32 = env.invoke_contract(
                    &registry,
                    &Symbol::new(&env, "get_uptime_factor"),
                    (agent.clone(),).into_val(&env),
                );
                if factor != 0 && !(5_000..=10_000).contains(&factor) {
                    return Err(Error::InvalidUptimeFactor);
                }
                if factor == 0 {
                    continue;
                }
                let numerator = amount
                    .checked_mul(available)
                    .ok_or(Error::RewardOverflow)?
                    .checked_mul(i128::from(factor))
                    .ok_or(Error::RewardOverflow)?;
                let denominator = total_stake
                    .checked_mul(BPS_SCALE)
                    .ok_or(Error::RewardOverflow)?;
                let share = numerator / denominator;
                if share > 0 {
                    let owner =
                        registry_owner(&env, &registry, &agent).ok_or(Error::Unauthorized)?;
                    rewards.set(owner.clone(), rewards.get(owner).unwrap_or(0) + share);
                    distributed = distributed
                        .checked_add(share)
                        .ok_or(Error::RewardOverflow)?;
                }
            }
        }

        for (owner, share) in rewards.iter() {
            let key = DataKey::ClaimableRewards(owner.clone());
            let existing: i128 = env.storage().persistent().get(&key).unwrap_or(0);
            let claimable = existing.checked_add(share).ok_or(Error::RewardOverflow)?;
            env.storage().persistent().set(&key, &claimable);
            extend_persistent_ttl(&env, &key);
        }

        let token = token::Client::new(&env, &load_token(&env));
        token.transfer(&admin, &env.current_contract_address(), &reward_pool);
        env.storage()
            .instance()
            .set(&DataKey::RewardRemainder, &(available - distributed));
        extend_instance_ttl(&env);
        env.events().publish(
            (Symbol::new(&env, "RewardsDistributed"),),
            (distributed, rewards.len()),
        );
        Ok(())
    }

    /// Withdraw a wallet's pending rewards.
    pub fn claim_rewards(env: Env, agent_id: Address) -> i128 {
        agent_id.require_auth();
        let amount = Self::get_claimable_rewards(env.clone(), agent_id.clone());
        if amount > 0 {
            env.storage()
                .persistent()
                .remove(&DataKey::ClaimableRewards(agent_id.clone()));
            token::Client::new(&env, &load_token(&env)).transfer(
                &env.current_contract_address(),
                &agent_id,
                &amount,
            );
            extend_instance_ttl(&env);
            env.events()
                .publish((Symbol::new(&env, "RewardsClaimed"), agent_id), amount);
        }
        amount
    }

    /// Read a wallet's pending reward balance.
    pub fn get_claimable_rewards(env: Env, agent_id: Address) -> i128 {
        extend_instance_ttl(&env);
        env.storage()
            .persistent()
            .get(&DataKey::ClaimableRewards(agent_id))
            .unwrap_or(0)
    }

    /// Distribute a payer-funded reward proportional to a delegatee's pool.
    pub fn distribute_agent_reward(
        env: Env,
        payer: Address,
        agent: Address,
        amount: i128,
    ) -> Result<(), Error> {
        payer.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidDelegation);
        }
        let active = delegations(&env, &agent);
        let delegated = delegation_total(&active)?;
        let total = own_stake(&env, &agent)
            .checked_add(delegated)
            .ok_or(Error::ArithmeticOverflow)?;
        if total == 0 {
            return Err(Error::StakeNotFound);
        }
        let asset = token::Client::new(&env, &load_token(&env));
        let mut reward_left = amount;
        let mut weight: i128 = 0;
        let mut paid: i128 = 0;
        for record in active.iter() {
            weight = weight
                .checked_add(record.amount)
                .ok_or(Error::ArithmeticOverflow)?;
            let cumulative = (amount
                .checked_mul(weight)
                .ok_or(Error::ArithmeticOverflow)?
                / total)
                .min(reward_left);
            let reward = cumulative - paid;
            if reward > 0 && payer != record.delegator {
                asset.transfer(&payer, &record.delegator, &reward);
                reward_left -= reward;
            }
            paid = cumulative;
        }
        if reward_left > 0 && payer != agent {
            asset.transfer(&payer, &agent, &reward_left);
        }
        extend_instance_ttl(&env);
        Ok(())
    }

    // ── Delegation (issue #1036) ──────────────────────────────────────────

    /// Associate a wallet with an agent it owns in the registry.
    pub fn bind_agent(env: Env, owner: Address, agent_id: Symbol) -> Result<(), Error> {
        owner.require_auth();
        if registered_owner(&env, &agent_id) != Some(owner.clone()) {
            return Err(Error::UnknownDelegatee);
        }
        let key = DataKey::RegisteredAgent(owner.clone());
        save(&env, &key, &agent_id);
        extend_instance_ttl(&env);
        Ok(())
    }

    /// Move tokens into a wallet's own, delegatable stake balance.
    pub fn fund_stake(env: Env, owner: Address, amount: i128) -> Result<(), Error> {
        owner.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidDelegation);
        }
        let balance = own_stake(&env, &owner)
            .checked_add(amount)
            .ok_or(Error::ArithmeticOverflow)?;
        token::Client::new(&env, &load_token(&env)).transfer(
            &owner,
            &env.current_contract_address(),
            &amount,
        );
        save(&env, &DataKey::OwnStake(owner), &balance);
        extend_instance_ttl(&env);
        Ok(())
    }

    /// Attribute `amount` of the delegator's funded stake to a delegatee pool.
    ///
    /// Delegated stake immediately counts toward the delegatee's bond because
    /// `is_sufficiently_staked` reads the delegatee's effective (own plus
    /// delegated) stake. A delegator may keep active delegations to at most
    /// [`MAX_DELEGATEES_PER_DELEGATOR`] distinct delegatees, and a delegatee
    /// pool tracks at most [`MAX_DELEGATORS_PER_DELEGATEE`] delegators.
    pub fn delegate_stake(
        env: Env,
        delegator: Address,
        delegatee: Address,
        amount: i128,
    ) -> Result<(), Error> {
        delegator.require_auth();
        if amount <= 0 || delegator == delegatee {
            return Err(Error::InvalidDelegation);
        }
        let binding = DataKey::RegisteredAgent(delegatee.clone());
        let agent: Symbol = env
            .storage()
            .persistent()
            .get(&binding)
            .ok_or(Error::UnknownDelegatee)?;
        if registered_owner(&env, &agent) != Some(delegatee.clone()) {
            return Err(Error::UnknownDelegatee);
        }
        if Self::is_blacklisted(env.clone(), delegatee.clone()) {
            return Err(Error::AgentBlacklisted);
        }
        let balance = own_stake(&env, &delegator);
        if balance < amount {
            return Err(Error::StakeNotFound);
        }

        let mut active = delegations(&env, &delegatee);
        let unbonding = pending(&env, &delegatee);
        let existing = active
            .iter()
            .position(|record| record.delegator == delegator);
        let mut distinct_delegatees = delegatee_count(&env, &delegator);
        match existing {
            Some(index) => {
                let index = index as u32;
                let mut record = active.get(index).unwrap();
                record.amount = record
                    .amount
                    .checked_add(amount)
                    .ok_or(Error::ArithmeticOverflow)?;
                active.set(index, record);
            }
            None => {
                // Pending positions keep their slot until claimed so they remain
                // slashable within the same bounded budget as active ones.
                let pending_only = unbonding
                    .iter()
                    .filter(|position| {
                        position.delegator != delegatee
                            && !active
                                .iter()
                                .any(|record| record.delegator == position.delegator)
                    })
                    .count() as u32;
                let already_pending = unbonding
                    .iter()
                    .any(|position| position.delegator == delegator);
                if active.len() + pending_only >= MAX_DELEGATORS_PER_DELEGATEE && !already_pending {
                    return Err(Error::DelegatorLimitReached);
                }
                if distinct_delegatees >= MAX_DELEGATEES_PER_DELEGATOR {
                    return Err(Error::DelegateeLimitReached);
                }
                distinct_delegatees += 1;
                env.storage().persistent().set(
                    &DataKey::DelegateeCount(delegator.clone()),
                    &distinct_delegatees,
                );
                extend_persistent_ttl(&env, &DataKey::DelegateeCount(delegator.clone()));
                active.push_back(DelegationRecord {
                    delegator: delegator.clone(),
                    amount,
                    delegated_at: env.ledger().timestamp(),
                });
            }
        }

        save(
            &env,
            &DataKey::OwnStake(delegator.clone()),
            &(balance - amount),
        );
        save(&env, &DataKey::Delegations(delegatee.clone()), &active);
        extend_persistent_ttl(&env, &binding);
        extend_instance_ttl(&env);
        env.events().publish(
            (symbol_short!("staking"), symbol_short!("delegated")),
            StakeDelegated {
                delegator,
                delegatee,
                amount,
            },
        );
        Ok(())
    }

    /// Revoke a delegation in full. The delegator's funds enter the 48-hour
    /// cooldown and are returned by `claim_undelegated` once it elapses.
    pub fn revoke_delegation(
        env: Env,
        delegator: Address,
        delegatee: Address,
    ) -> Result<(), Error> {
        let active = delegations(&env, &delegatee);
        let amount = active
            .iter()
            .find(|record| record.delegator == delegator)
            .map(|record| record.amount)
            .ok_or(Error::DelegationNotFound)?;
        Self::undelegate_stake(env, delegator, delegatee, amount)
    }

    /// Begin unbonding; passing the caller as both addresses unbonds own stake.
    pub fn undelegate_stake(
        env: Env,
        delegator: Address,
        delegatee: Address,
        amount: i128,
    ) -> Result<(), Error> {
        delegator.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidDelegation);
        }
        let mut unbonding = pending(&env, &delegatee);
        if unbonding
            .iter()
            .any(|position| position.delegator == delegator)
        {
            return Err(Error::PendingUndelegationExists);
        }
        if delegator == delegatee {
            let balance = own_stake(&env, &delegator);
            if balance < amount {
                return Err(Error::StakeNotFound);
            }
            save(
                &env,
                &DataKey::OwnStake(delegator.clone()),
                &(balance - amount),
            );
        } else {
            let mut active = delegations(&env, &delegatee);
            let index = active
                .iter()
                .position(|record| record.delegator == delegator)
                .ok_or(Error::DelegationNotFound)?;
            let index = index as u32;
            let mut record = active.get(index).unwrap();
            if amount > record.amount {
                return Err(Error::StakeNotFound);
            }
            record.amount -= amount;
            let pool_exhausted = record.amount == 0;
            if pool_exhausted {
                active.remove(index);
            } else {
                active.set(index, record);
            }
            save(&env, &DataKey::Delegations(delegatee.clone()), &active);
            if pool_exhausted {
                let count_key = DataKey::DelegateeCount(delegator.clone());
                let count: u32 = env.storage().persistent().get(&count_key).unwrap_or(0);
                env.storage()
                    .persistent()
                    .set(&count_key, &count.saturating_sub(1));
                extend_persistent_ttl(&env, &count_key);
            }
        }
        let claimable_at = env.ledger().timestamp() + DELEGATION_COOLDOWN_SECS;
        unbonding.push_back(PendingUndelegation {
            delegator: delegator.clone(),
            amount,
            claimable_at,
        });
        save(
            &env,
            &DataKey::PendingUndelegations(delegatee.clone()),
            &unbonding,
        );
        extend_instance_ttl(&env);
        env.events().publish(
            (symbol_short!("staking"), symbol_short!("revoked")),
            DelegationRevoked {
                delegator,
                delegatee,
                amount,
                claimable_at,
            },
        );
        Ok(())
    }

    /// Return unbonded stake after the cooldown elapsed.
    pub fn claim_undelegated(
        env: Env,
        delegator: Address,
        delegatee: Address,
    ) -> Result<i128, Error> {
        delegator.require_auth();
        let mut unbonding = pending(&env, &delegatee);
        let index = unbonding
            .iter()
            .position(|position| position.delegator == delegator)
            .ok_or(Error::UnbondingNotFound)?;
        let index = index as u32;
        let position = unbonding.get(index).unwrap();
        if env.ledger().timestamp() < position.claimable_at {
            return Err(Error::UnbondingPeriodActive);
        }
        unbonding.remove(index);
        save(
            &env,
            &DataKey::PendingUndelegations(delegatee.clone()),
            &unbonding,
        );
        if delegator == delegatee {
            if position.amount > 0 {
                token::Client::new(&env, &load_token(&env)).transfer(
                    &env.current_contract_address(),
                    &delegator,
                    &position.amount,
                );
            }
        } else {
            let balance = own_stake(&env, &delegator)
                .checked_add(position.amount)
                .ok_or(Error::ArithmeticOverflow)?;
            save(&env, &DataKey::OwnStake(delegator), &balance);
        }
        extend_instance_ttl(&env);
        Ok(position.amount)
    }

    /// Active delegations attributed to a delegatee pool.
    pub fn get_delegations(env: Env, delegatee: Address) -> Vec<DelegationRecord> {
        delegations(&env, &delegatee)
    }

    /// Distinct delegatee count currently tracked for a delegator.
    pub fn get_delegatee_count(env: Env, delegator: Address) -> u32 {
        delegatee_count(&env, &delegator)
    }

    /// Own plus delegated stake attributed to a wallet.
    pub fn get_effective_stake(env: Env, agent: Address) -> Result<i128, Error> {
        own_stake(&env, &agent)
            .checked_add(delegation_total(&delegations(&env, &agent))?)
            .ok_or(Error::ArithmeticOverflow)
    }

    // ── Bond lifecycle ────────────────────────────────────────────────────

    /// Lock a token-backed stake bond against a capability.
    pub fn stake_bond(
        env: Env,
        owner: Address,
        agent_id: Symbol,
        capability: Symbol,
        amount_stroops: i128,
    ) {
        require_bond_owner(&env, &owner, &agent_id, &capability);

        if reward_sources(&env).is_some() {
            let custody_key = DataKey::CustodialBond(agent_id.clone(), capability.clone());
            let mut bonds = active_reward_bonds(&env);
            let unbonding_key = DataKey::UnbondingRecord(agent_id.clone(), capability.clone());
            if env.storage().persistent().has(&custody_key)
                || env.storage().persistent().has(&unbonding_key)
                || bonds.len() >= MAX_REWARD_BONDS
                || !(1..=i128::from(i64::MAX)).contains(&amount_stroops)
            {
                soroban_sdk::panic_with_error!(&env, Error::InvalidRewardPool);
            }
            env.storage().persistent().set(&custody_key, &owner);
            extend_persistent_ttl(&env, &custody_key);
            bonds.set((agent_id.clone(), capability.clone()), amount_stroops);
            env.storage()
                .persistent()
                .set(&DataKey::ActiveRewardBonds, &bonds);
            extend_persistent_ttl(&env, &DataKey::ActiveRewardBonds);
            token::Client::new(&env, &load_token(&env)).transfer(
                &owner,
                &env.current_contract_address(),
                &amount_stroops,
            );
        }

        let min_stake = env
            .storage()
            .persistent()
            .get(&DataKey::MinStakePerCapability(capability.clone()))
            .unwrap_or(DEFAULT_MIN_STAKE_STROOPS);
        if amount_stroops < min_stake {
            panic!("stake below minimum");
        }

        let key = DataKey::StakeRecord(agent_id.clone(), capability.clone());
        let storage = env.storage().persistent();
        if env.storage().instance().has(&DataKey::VotingStakeEnabled) {
            if amount_stroops <= 0 {
                panic!("stake must be positive");
            }
            let id_key = DataKey::ActiveBondId(owner.clone(), capability.clone());
            if storage.has(&key) || storage.has(&id_key) {
                panic!("stake already exists");
            }
            token::Client::new(&env, &load_token(&env)).transfer(
                &owner,
                &env.current_contract_address(),
                &amount_stroops,
            );
            let owner_key = DataKey::ActiveBondOwner(agent_id.clone(), capability.clone());
            storage.set(&owner_key, &owner);
            storage.set(&id_key, &agent_id);
            extend_persistent_ttl(&env, &owner_key);
            extend_persistent_ttl(&env, &id_key);
            record_stake_change(&env, &owner, amount_stroops);
        }

        let ledger_seq = env.ledger().sequence() as u64;
        let record = StakeRecord {
            agent_id: agent_id.clone(),
            capability: capability.clone(),
            amount_stroops,
            staked_at: ledger_seq,
            unbonding_since: None,
        };
        env.storage().persistent().set(&key, &record);
        extend_persistent_ttl(&env, &key);
        extend_instance_ttl(&env);
        env.events().publish(
            (symbol_short!("staking"), symbol_short!("staked")),
            BondStakedEvent {
                agent_id,
                capability,
                amount_stroops,
            },
        );
    }

    /// Initiate the 7-day unbonding period for an active stake.
    pub fn unstake_bond(env: Env, owner: Address, agent_id: Symbol, capability: Symbol) {
        owner.require_auth();
        require_bond_owner(&env, &owner, &agent_id, &capability);

        let stake_key = DataKey::StakeRecord(agent_id.clone(), capability.clone());
        let record: StakeRecord = env
            .storage()
            .persistent()
            .get(&stake_key)
            .unwrap_or_else(|| panic!("stake not found"));

        let storage = env.storage().persistent();
        let owner_key = DataKey::ActiveBondOwner(agent_id.clone(), capability.clone());
        let unbonding_owner_key = DataKey::UnbondingOwner(agent_id.clone(), capability.clone());
        let unbonding_key = DataKey::UnbondingRecord(agent_id.clone(), capability.clone());
        if storage.has(&unbonding_owner_key) || storage.has(&unbonding_key) {
            panic!("unbonding already exists");
        }
        if let Some(bond_owner) = storage.get::<_, Address>(&owner_key) {
            if owner != bond_owner {
                panic!("wrong bond owner");
            }
            record_stake_change(&env, &owner, -record.amount_stroops);
            storage.remove(&owner_key);
            storage.remove(&DataKey::ActiveBondId(owner.clone(), capability.clone()));
            storage.set(&unbonding_owner_key, &owner);
            extend_persistent_ttl(&env, &unbonding_owner_key);
        }

        env.storage().persistent().remove(&stake_key);
        detach_reward_bond(&env, &agent_id, &capability);
        extend_persistent_ttl(
            &env,
            &DataKey::CustodialBond(agent_id.clone(), capability.clone()),
        );

        let current_ledger = env.ledger().sequence() as u64;
        let claimable_at = current_ledger + UNBONDING_PERIOD_LEDGERS as u64;
        let unbonding = UnbondingRecord {
            agent_id: agent_id.clone(),
            capability: capability.clone(),
            amount_stroops: record.amount_stroops,
            unbonding_since: current_ledger,
            claimable_at,
        };
        env.storage().persistent().set(&unbonding_key, &unbonding);
        extend_persistent_ttl(&env, &unbonding_key);
        extend_instance_ttl(&env);
        env.events().publish(
            (symbol_short!("staking"), symbol_short!("unstaked")),
            BondUnstakedEvent {
                agent_id,
                capability,
                amount_stroops: record.amount_stroops,
                claimable_at,
            },
        );
    }

    /// Claim an unbonded stake after the waiting period elapsed.
    pub fn claim_unbonded(env: Env, owner: Address, agent_id: Symbol, capability: Symbol) {
        owner.require_auth();
        require_bond_owner(&env, &owner, &agent_id, &capability);

        let unbonding_key = DataKey::UnbondingRecord(agent_id.clone(), capability.clone());
        let record: UnbondingRecord = env
            .storage()
            .persistent()
            .get(&unbonding_key)
            .unwrap_or_else(|| panic!("unbonding not found"));

        if (env.ledger().sequence() as u64) < record.claimable_at {
            panic!("unbonding period not elapsed");
        }

        let storage = env.storage().persistent();
        let unbonding_owner_key = DataKey::UnbondingOwner(agent_id.clone(), capability.clone());
        let custody_key = DataKey::CustodialBond(agent_id.clone(), capability.clone());
        let mut custody_transferred = false;
        if storage.has(&unbonding_owner_key) {
            storage.remove(&unbonding_owner_key);
            token::Client::new(&env, &load_token(&env)).transfer(
                &env.current_contract_address(),
                &owner,
                &record.amount_stroops,
            );
            custody_transferred = true;
        }
        if storage.has(&custody_key) {
            storage.remove(&custody_key);
            if !custody_transferred {
                token::Client::new(&env, &load_token(&env)).transfer(
                    &env.current_contract_address(),
                    &owner,
                    &record.amount_stroops,
                );
            }
        }

        env.storage().persistent().remove(&unbonding_key);
        extend_instance_ttl(&env);
        env.events().publish(
            (symbol_short!("staking"), symbol_short!("claimed")),
            BondClaimedEvent {
                agent_id,
                capability,
                amount_stroops: record.amount_stroops,
            },
        );
    }

    // ── Slashing ──────────────────────────────────────────────────────────

    /// Slash the entire remaining stake for an (agent, capability) bond.
    pub fn slash_bond(env: Env, agent_id: Symbol, capability: Symbol, reason: Symbol) {
        require_admin(&env);
        let treasury = load_treasury(&env);

        let stake_key = DataKey::StakeRecord(agent_id.clone(), capability.clone());
        let unbonding_key = DataKey::UnbondingRecord(agent_id.clone(), capability.clone());
        let active_owner_key = DataKey::ActiveBondOwner(agent_id.clone(), capability.clone());
        let unbonding_owner_key = DataKey::UnbondingOwner(agent_id.clone(), capability.clone());
        let custody_key = DataKey::CustodialBond(agent_id.clone(), capability.clone());
        let storage = env.storage().persistent();

        let mut amount_stroops: Option<i128> = None;
        if let Some(record) = storage.get::<_, StakeRecord>(&stake_key) {
            storage.remove(&stake_key);
            if let Some(owner) = storage.get::<_, Address>(&active_owner_key) {
                storage.remove(&active_owner_key);
                storage.remove(&DataKey::ActiveBondId(owner.clone(), capability.clone()));
                record_stake_change(&env, &owner, -record.amount_stroops);
                token::Client::new(&env, &load_token(&env)).transfer(
                    &env.current_contract_address(),
                    &treasury,
                    &record.amount_stroops,
                );
            }
            amount_stroops = Some(record.amount_stroops);
        }
        if amount_stroops.is_none() {
            if let Some(record) = storage.get::<_, UnbondingRecord>(&unbonding_key) {
                storage.remove(&unbonding_key);
                if storage.has(&unbonding_owner_key) {
                    storage.remove(&unbonding_owner_key);
                    token::Client::new(&env, &load_token(&env)).transfer(
                        &env.current_contract_address(),
                        &treasury,
                        &record.amount_stroops,
                    );
                }
                amount_stroops = Some(record.amount_stroops);
            }
        }
        let amount_stroops = amount_stroops.unwrap_or_else(|| panic!("stake not found"));

        detach_reward_bond(&env, &agent_id, &capability);
        if storage.has(&custody_key) {
            storage.remove(&custody_key);
            token::Client::new(&env, &load_token(&env)).transfer(
                &env.current_contract_address(),
                &treasury,
                &amount_stroops,
            );
        }
        extend_instance_ttl(&env);
        env.events().publish(
            (symbol_short!("staking"), symbol_short!("slashed")),
            BondSlashedEvent {
                agent_id,
                reason,
                amount_stroops,
                treasury,
            },
        );
    }

    /// Slash an agent's token-backed and address-keyed stake proportionally.
    ///
    /// Only the configured dispute_resolution contract may call this.
    pub fn slash(
        env: Env,
        agent_id: Address,
        capability: Bytes,
        slash_amount: i128,
        reason: Bytes,
    ) {
        let registry: Option<Address> = env.storage().instance().get(&DataKey::AuthRegistry);
        let dr_contract = if let Some(registry) = registry {
            let caller: Address = env.invoke_contract(
                &registry,
                &Symbol::new(&env, "get_contract"),
                (soroban_sdk::String::from_str(&env, "dispute_resolution"),).into_val(&env),
            );
            if !registry_allows(&env, &registry, &caller, "slash") {
                soroban_sdk::panic_with_error!(&env, Error::CallerNotDisputeResolution);
            }
            caller
        } else {
            load_dispute_resolution(&env)
        };
        dr_contract.require_auth();

        if slash_amount <= 0 {
            soroban_sdk::panic_with_error!(&env, Error::InvalidSlashAmount);
        }

        let treasury = load_treasury(&env);
        let current_ledger = env.ledger().sequence();
        let storage = env.storage().persistent();

        // Collect every slashable component with its storage mutation plan.
        let addr_key = DataKey::AddressStakeRecord(agent_id.clone(), capability.clone());
        let legacy: Option<AddressStakeRecord> = storage.get(&addr_key);
        let legacy_amount = legacy.as_ref().map_or(0, |record| record.amount_stroops);
        let own = own_stake(&env, &agent_id);
        let active = delegations(&env, &agent_id);
        let mut unbonding = pending(&env, &agent_id);
        let delegated = delegation_total(&active).unwrap_or(0);
        let unbonding_total: i128 = unbonding.iter().map(|position| position.amount).sum();
        let token_backed = own + delegated + unbonding_total;
        let total = legacy_amount.checked_add(token_backed).unwrap_or(i128::MAX);
        if total == 0 {
            soroban_sdk::panic_with_error!(&env, Error::AddressStakeNotFound);
        }
        let actual_slash = slash_amount.min(total);

        // Deduct greedily and exactly across components, in a fixed order.
        let mut remaining_deduction = actual_slash;
        let deduct = |component: i128, remaining: &mut i128| -> i128 {
            let taken = component.min(*remaining);
            *remaining -= taken;
            taken
        };

        let remaining_stake = total - actual_slash;
        if let Some(mut record) = legacy {
            record.amount_stroops -= deduct(record.amount_stroops, &mut remaining_deduction);
            if record.amount_stroops == 0 {
                storage.remove(&addr_key);
            } else {
                save(&env, &addr_key, &record);
            }
        }
        let own_remaining = own - deduct(own, &mut remaining_deduction);
        if own > 0 {
            save(&env, &DataKey::OwnStake(agent_id.clone()), &own_remaining);
        }
        let mut remaining_delegations = Vec::new(&env);
        for mut record in active.iter() {
            record.amount -= deduct(record.amount, &mut remaining_deduction);
            if record.amount > 0 {
                remaining_delegations.push_back(record);
            }
        }
        save(
            &env,
            &DataKey::Delegations(agent_id.clone()),
            &remaining_delegations,
        );
        let mut remaining_pending = Vec::new(&env);
        for mut position in unbonding.iter() {
            position.amount -= deduct(position.amount, &mut remaining_deduction);
            if position.amount > 0 {
                remaining_pending.push_back(position);
            }
        }
        unbonding = remaining_pending;
        save(
            &env,
            &DataKey::PendingUndelegations(agent_id.clone()),
            &unbonding,
        );

        if token_backed > 0 && remaining_stake == 0 {
            let blacklist_expires = current_ledger.saturating_add(BLACKLIST_PERIOD_LEDGERS);
            save(
                &env,
                &DataKey::Blacklist(agent_id.clone()),
                &blacklist_expires,
            );
        }

        let transferred = actual_slash.min(token_backed.max(0));
        if transferred > 0 {
            token::Client::new(&env, &load_token(&env)).transfer(
                &env.current_contract_address(),
                &treasury,
                &transferred,
            );
        }
        extend_instance_ttl(&env);
        env.events().publish(
            (symbol_short!("staking"), symbol_short!("cap_slshd")),
            CapabilitySlashedEvent {
                agent_id,
                capability,
                slash_amount: actual_slash,
                remaining_stake,
                ledger: current_ledger,
            },
        );
        // The dispute_resolution contract tracks the reason code off-chain.
        let _ = reason;
    }

    /// Slash an address-keyed stake by canonical reason percentage.
    pub fn slash_by_reason(
        env: Env,
        agent_id: Address,
        capability: Bytes,
        reason: SlashReason,
        percentage: u32,
    ) {
        let dr_contract = load_dispute_resolution(&env);
        dr_contract.require_auth();

        let expected = expected_percentage_for_reason(&reason);
        if percentage != expected {
            panic!("slash percentage mismatch");
        }

        let current_ledger = env.ledger().sequence();
        let addr_key = DataKey::AddressStakeRecord(agent_id.clone(), capability.clone());
        let record: AddressStakeRecord = env
            .storage()
            .persistent()
            .get(&addr_key)
            .unwrap_or_else(|| panic!("stake not found"));

        let slash_amount = record.amount_stroops * (percentage as i128) / 100;
        let remaining = record.amount_stroops - slash_amount;

        if remaining == 0 {
            env.storage().persistent().remove(&addr_key);
            let blacklist_expires = current_ledger.saturating_add(BLACKLIST_PERIOD_LEDGERS);
            let bl_key = DataKey::Blacklist(agent_id.clone());
            env.storage().persistent().set(&bl_key, &blacklist_expires);
            extend_persistent_ttl(&env, &bl_key);
        } else {
            let updated = AddressStakeRecord {
                amount_stroops: remaining,
                ..record
            };
            env.storage().persistent().set(&addr_key, &updated);
            extend_persistent_ttl(&env, &addr_key);
        }

        let history_key = DataKey::SlashHistory(agent_id.clone());
        let mut history: Vec<SlashRecord> = env
            .storage()
            .persistent()
            .get(&history_key)
            .unwrap_or_else(|| Vec::new(&env));
        history.push_back(SlashRecord {
            reason: reason.clone(),
            amount_slashed: slash_amount,
            remaining_stake: remaining,
            timestamp_ledger: current_ledger,
        });
        env.storage().persistent().set(&history_key, &history);
        extend_persistent_ttl(&env, &history_key);
        extend_instance_ttl(&env);
        env.events().publish(
            (symbol_short!("staking"), symbol_short!("slshapply")),
            SlashAppliedEvent {
                agent_id,
                reason,
                amount_slashed: slash_amount,
                new_stake_balance: remaining,
            },
        );
    }

    /// Full slash history recorded for an agent.
    pub fn get_slash_history(env: Env, agent_id: Address) -> Vec<SlashRecord> {
        extend_instance_ttl(&env);
        env.storage()
            .persistent()
            .get(&DataKey::SlashHistory(agent_id))
            .unwrap_or_else(|| Vec::new(&env))
    }

    // ── Queries ───────────────────────────────────────────────────────────

    /// Active stake record for an (agent, capability) pair.
    pub fn get_stake(env: Env, agent_id: Symbol, capability: Symbol) -> Option<StakeRecord> {
        extend_instance_ttl(&env);
        env.storage()
            .persistent()
            .get(&DataKey::StakeRecord(agent_id, capability))
    }

    /// Unbonding record for an (agent, capability) pair.
    pub fn get_unbonding(
        env: Env,
        agent_id: Symbol,
        capability: Symbol,
    ) -> Option<UnbondingRecord> {
        extend_instance_ttl(&env);
        env.storage()
            .persistent()
            .get(&DataKey::UnbondingRecord(agent_id, capability))
    }

    /// Whether the agent's own plus delegated stake meets the capability minimum.
    pub fn is_sufficiently_staked(env: Env, agent_id: Symbol, capability: Symbol) -> bool {
        extend_instance_ttl(&env);
        let min_stake: i128 = env
            .storage()
            .persistent()
            .get(&DataKey::MinStakePerCapability(capability.clone()))
            .unwrap_or(DEFAULT_MIN_STAKE_STROOPS);

        let own = env
            .storage()
            .persistent()
            .get::<_, StakeRecord>(&DataKey::StakeRecord(agent_id.clone(), capability))
            .map(|record| record.amount_stroops);
        if let Some(owner) = registered_owner(&env, &agent_id) {
            if Self::is_blacklisted(env.clone(), owner.clone()) {
                return false;
            }
            let binding = DataKey::RegisteredAgent(owner.clone());
            let bound_agent: Option<Symbol> = env.storage().persistent().get(&binding);
            let delegated_and_own = if bound_agent == Some(agent_id.clone()) {
                extend_persistent_ttl(&env, &binding);
                Self::get_effective_stake(env, owner).unwrap_or(0)
            } else {
                0
            };
            return (own.is_some() || delegated_and_own > 0)
                && own.unwrap_or(0).saturating_add(delegated_and_own) >= min_stake;
        }
        own.is_some_and(|amount| amount >= min_stake)
    }

    /// Whether an agent's blacklist entry has not yet expired.
    pub fn is_blacklisted(env: Env, agent_id: Address) -> bool {
        extend_instance_ttl(&env);
        let key = DataKey::Blacklist(agent_id);
        match env.storage().persistent().get::<DataKey, u32>(&key) {
            Some(expires_at) => env.ledger().sequence() < expires_at,
            None => false,
        }
    }
}

#[cfg(test)]
mod test;
