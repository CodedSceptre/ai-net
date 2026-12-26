#![no_std]
// The tuple-topic `events().publish` calls below keep the historical event
// encoding; SDK 28 deprecates the raw publish method in favour of
// `#[contractevent]`, which would change the emitted ABI.
#![allow(deprecated)]

//! # PaymentEscrow Contract
//!
//! Manages on-chain escrow for agent task payments.
//!
//! ## Coordinator authorization model (issue #1040)
//!
//! A single coordinator address is stored in instance storage and is the only
//! address authorized to lock, release, and refund escrowed task payments:
//!
//! - `initialize(coordinator)` stores the first authorized coordinator.
//! - `set_coordinator(coordinator)` rotates the coordinator; it requires
//!   authorization from the currently stored coordinator (the escrow's admin
//!   role) and emits a `CoordinatorUpdatedEvent`.
//! - `lock_funds`, `release_funds`, and `refund_funds` authorize the stored
//!   coordinator via `require_auth`, so no other contract can impersonate the
//!   coordinator when it calls into this escrow. When an authorization registry
//!   is configured via `set_auth_registry`, the registry must additionally
//!   approve the coordinator for the specific function before `require_auth`
//!   runs.
//! - After the escrow timeout elapses, `refund_funds` becomes callable by
//!   anyone so submitters can always recover their funds.
//!
//! ## Lifecycle
//!
//! 1. **`lock_funds`** — the coordinator locks a payment amount for a
//!    (task_id, node_id) pair on behalf of a submitter.
//! 2. **`release_funds`** — the coordinator releases funds to the agent after
//!    successful completion, collecting any configured platform fee.
//! 3. **`refund_funds`** — the coordinator refunds the submitter; after the
//!    timeout anyone may trigger the auto-refund.
//!
//! ## Emergency pause
//!
//! `set_governance(governance)` binds a multisig/governance address that may
//! call `pause`/`unpause`. While paused, new locks are rejected; releases and
//! refunds keep working so fund holders are never blocked from recovering
//! escrowed value.
//!
//! ## Token custody
//!
//! When a custody token is configured (via `configure_sla_refunds`) or a fee
//! collection platform supplies an escrow fee token, locked escrows pull the
//! locked amount into the contract and settlement transfers the funds back out
//! to the agent or submitter.

mod errors;
mod types;

pub use errors::Error;
pub use types::*;

use soroban_sdk::auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation};
use soroban_sdk::xdr::ToXdr;
use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short, token, Address, Env, IntoVal, Symbol, Val,
    Vec,
};

/// Escrow timeout applied to new locks: 7 days in seconds.
pub const ESCROW_TIMEOUT_SECS: u64 = 7 * 24 * 60 * 60;

/// Node identifier used by the legacy single-node lock/release/refund API.
pub const LEGACY_NODE_ID: &str = "main";

// ─── Storage keys ─────────────────────────────────────────────────────────────

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
enum DataKey {
    /// Authorized coordinator address.
    Coordinator,
    /// Governance address permitted to pause/unpause.
    Governance,
    /// Emergency pause flag.
    Paused,
    /// Per-(task_id, node_id) escrow record.
    Escrow(Symbol, Symbol),
    /// Treasury address receiving platform fees.
    Treasury,
    /// Platform config contract address (optional).
    PlatformConfig,
    /// Authorization registry consulted before coordinator auth.
    AuthRegistry,
    /// Platform fee in basis points (1 bps = 0.01%).
    PlatformFeeBps,
    /// Cumulative platform fees collected in stroops.
    TotalFeesCollected,
    /// task_store address authorized to trigger SLA refunds.
    SlaCaller,
    /// Token contract used for custody of newly locked escrows.
    CustodyToken,
    /// Fee collection platform and its escrow fee token.
    PlatformFunding,
    /// Custodied token address for one locked escrow.
    FundedAsset(Symbol, Symbol),
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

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

fn require_not_paused(env: &Env) -> Result<(), Error> {
    let paused: bool = env
        .storage()
        .instance()
        .get(&DataKey::Paused)
        .unwrap_or(false);
    if paused {
        return Err(Error::ContractPaused);
    }
    Ok(())
}

fn escrow_key(task_id: Symbol, node_id: Symbol) -> DataKey {
    DataKey::Escrow(task_id, node_id)
}

fn read_record(env: &Env, key: &DataKey) -> Result<EscrowRecord, Error> {
    env.storage()
        .persistent()
        .get(key)
        .ok_or(Error::NotFound)
}

fn emit_locked(env: &Env, task_id: &Symbol, node_id: &Symbol, amount: i128) {
    env.events().publish(
        (symbol_short!("escrow"), symbol_short!("locked")),
        (task_id.clone(), node_id.clone(), amount),
    );
}

fn emit_released(env: &Env, task_id: &Symbol, node_id: &Symbol, amount: i128) {
    env.events().publish(
        (symbol_short!("escrow"), symbol_short!("released")),
        (task_id.clone(), node_id.clone(), amount),
    );
}

fn emit_refunded(env: &Env, task_id: &Symbol, node_id: &Symbol, amount: i128) {
    env.events().publish(
        (symbol_short!("escrow"), symbol_short!("refunded")),
        (task_id.clone(), node_id.clone(), amount),
    );
}

fn fee_split(amount: i128, fee_bps: u32) -> i128 {
    if fee_bps == 0 {
        return 0;
    }
    let bps = i128::from(fee_bps);
    amount / 10_000 * bps + amount % 10_000 * bps / 10_000
}

// ─── Contract ─────────────────────────────────────────────────────────────────

#[contract]
pub struct PaymentEscrowContract;

#[contractimpl]
impl PaymentEscrowContract {
    /// Initialize the contract with the authorized coordinator address.
    pub fn initialize(env: Env, coordinator: Address) -> Result<(), Error> {
        if env.storage().instance().has(&DataKey::Coordinator) {
            return Err(Error::AlreadyInitialized);
        }
        coordinator.require_auth();
        env.storage()
            .instance()
            .set(&DataKey::Coordinator, &coordinator);
        env.storage().instance().set(&DataKey::Paused, &false);
        Ok(())
    }

    // ── Coordinator authorization (issue #1040) ──────────────────────────

    /// Rotate the authorized coordinator address.
    ///
    /// Requires authorization from the currently stored coordinator, which is
    /// this escrow's admin role, and emits `CoordinatorUpdatedEvent`.
    pub fn set_coordinator(env: Env, coordinator: Address) -> Result<(), Error> {
        let old = Self::read_coordinator(&env)?;
        old.require_auth();
        env.storage()
            .instance()
            .set(&DataKey::Coordinator, &coordinator);
        env.events().publish(
            (symbol_short!("escrow"), symbol_short!("coord_upd")),
            CoordinatorUpdatedEvent {
                old_coordinator: old,
                new_coordinator: coordinator,
                ledger: env.ledger().sequence(),
            },
        );
        Ok(())
    }

    /// Read the currently authorized coordinator address.
    pub fn get_coordinator(env: Env) -> Option<Address> {
        env.storage().instance().get(&DataKey::Coordinator)
    }

    /// Bind the governance address permitted to pause/unpause the escrow.
    pub fn set_governance(env: Env, governance: Address) -> Result<(), Error> {
        Self::require_coordinator(&env, "set_governance")?;
        env.storage()
            .instance()
            .set(&DataKey::Governance, &governance);
        Ok(())
    }

    /// Read the configured governance address, if any.
    pub fn get_governance(env: Env) -> Option<Address> {
        env.storage().instance().get(&DataKey::Governance)
    }

    /// Pause new escrow locks; releases and refunds keep working.
    pub fn pause(env: Env) -> Result<(), Error> {
        let caller = Self::require_pause_authority(&env)?;
        env.storage().instance().set(&DataKey::Paused, &true);
        env.events().publish(
            (symbol_short!("escrow"), symbol_short!("paused")),
            PauseActivatedEvent { caller },
        );
        Ok(())
    }

    /// Lift an emergency pause.
    pub fn unpause(env: Env) -> Result<(), Error> {
        let caller = Self::require_pause_authority(&env)?;
        env.storage().instance().set(&DataKey::Paused, &false);
        env.events().publish(
            (symbol_short!("escrow"), symbol_short!("unpaused")),
            PauseLiftedEvent { caller },
        );
        Ok(())
    }

    /// Query the current pause state.
    pub fn get_pause_state(env: Env) -> bool {
        env.storage()
            .instance()
            .get(&DataKey::Paused)
            .unwrap_or(false)
    }

    // ── Configuration ────────────────────────────────────────────────────

    /// Set the treasury address receiving platform fees.
    pub fn set_treasury(env: Env, treasury: Address) -> Result<(), Error> {
        Self::require_coordinator(&env, "set_treasury")?;
        env.storage().instance().set(&DataKey::Treasury, &treasury);
        Ok(())
    }

    /// Read the configured treasury address.
    pub fn get_treasury(env: Env) -> Option<Address> {
        env.storage().instance().get(&DataKey::Treasury)
    }

    /// Set the platform fee in basis points (100 = 1%).
    pub fn set_platform_fee_bps(env: Env, fee_bps: u32) -> Result<(), Error> {
        Self::require_coordinator(&env, "set_platform_fee_bps")?;
        if fee_bps > 10_000 {
            return Err(Error::InvalidFeeBps);
        }
        env.storage()
            .instance()
            .set(&DataKey::PlatformFeeBps, &fee_bps);
        Ok(())
    }

    /// Read the configured platform fee in basis points.
    pub fn get_platform_fee_bps(env: Env) -> u32 {
        env.storage()
            .instance()
            .get(&DataKey::PlatformFeeBps)
            .unwrap_or(0)
    }

    /// Read the cumulative platform fees collected.
    pub fn get_total_fees_collected(env: Env) -> i128 {
        env.storage()
            .instance()
            .get(&DataKey::TotalFeesCollected)
            .unwrap_or(0)
    }

    /// Configure the authorization registry consulted for coordinator calls.
    pub fn set_auth_registry(env: Env, registry: Address) -> Result<(), Error> {
        Self::require_coordinator(&env, "set_auth_registry")?;
        env.storage()
            .instance()
            .set(&DataKey::AuthRegistry, &registry);
        Ok(())
    }

    /// Configure the platform config contract address.
    pub fn set_platform_config(env: Env, platform_config: Address) -> Result<(), Error> {
        Self::require_coordinator(&env, "set_platform_config")?;
        env.storage()
            .instance()
            .set(&DataKey::PlatformConfig, &platform_config);
        Ok(())
    }

    /// Enable token custody for new escrows and authorize the task store for
    /// SLA refunds.
    pub fn configure_sla_refunds(
        env: Env,
        task_store: Address,
        token_contract: Address,
    ) -> Result<(), Error> {
        Self::require_coordinator(&env, "configure_sla_refunds")?;
        env.storage().instance().set(&DataKey::SlaCaller, &task_store);
        env.storage()
            .instance()
            .set(&DataKey::CustodyToken, &token_contract);
        Ok(())
    }

    /// Enable platform fee collection for newly locked escrows.
    pub fn enable_fee_collection(env: Env, platform: Address) -> Result<(), Error> {
        Self::require_coordinator(&env, "enable_fee_collection")?;
        let fee_token: Option<Address> = env.invoke_contract(
            &platform,
            &Symbol::new(&env, "get_escrow_fee_token"),
            (env.current_contract_address(),).into_val(&env),
        );
        if fee_token.is_none() {
            return Err(Error::InvalidFeeCollection);
        }
        env.storage()
            .instance()
            .set(&DataKey::PlatformFunding, &(platform, fee_token));
        Ok(())
    }

    // ── Escrow lifecycle ─────────────────────────────────────────────────

    /// Lock `amount` stroops for a (task_id, node_id) pair.
    ///
    /// Only the authorized coordinator may call this; the escrow expires after
    /// [`ESCROW_TIMEOUT_SECS`] seconds.
    pub fn lock_funds(
        env: Env,
        task_id: Symbol,
        node_id: Symbol,
        submitter: Address,
        agent: Address,
        amount: i128,
    ) -> Result<(), Error> {
        Self::require_coordinator(&env, "lock_funds")?;
        require_not_paused(&env)?;
        submitter.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }

        let key = escrow_key(task_id.clone(), node_id.clone());
        if env.storage().persistent().has(&key) {
            return Err(Error::AlreadyLocked);
        }

        let now = env.ledger().timestamp();
        let record = EscrowRecord {
            amount,
            submitter: submitter.clone(),
            agent,
            locked_at: now,
            lock_ledger: env.ledger().sequence(),
            expires_at: now + ESCROW_TIMEOUT_SECS,
            status: EscrowStatus::Locked,
        };

        let custody: Option<Address> = env.storage().instance().get(&DataKey::CustodyToken);
        if let Some(asset) = custody {
            token::Client::new(&env, &asset).transfer(
                &submitter,
                &env.current_contract_address(),
                &amount,
            );
            env.storage().persistent().set(
                &DataKey::FundedAsset(task_id.clone(), node_id.clone()),
                &asset,
            );
        } else if let Some((_, token_contract)) = Self::funding_config(&env) {
            env.storage().persistent().set(
                &DataKey::FundedAsset(task_id.clone(), node_id.clone()),
                &token_contract,
            );
            token::Client::new(&env, &token_contract).transfer(
                &submitter,
                &env.current_contract_address(),
                &amount,
            );
        }

        let ttl = env.storage().max_ttl().min(241_920);
        env.storage().persistent().set(&key, &record);
        env.storage()
            .persistent()
            .extend_ttl(&key, ttl.saturating_sub(1), ttl);
        emit_locked(&env, &task_id, &node_id, amount);
        Ok(())
    }

    /// Release locked funds to the agent after successful task completion.
    ///
    /// Only the authorized coordinator may call this. Rejected after the escrow
    /// timeout and within the two-ledger lock window.
    pub fn release_funds(
        env: Env,
        task_id: Symbol,
        node_id: Symbol,
    ) -> Result<EscrowRecord, Error> {
        Self::require_coordinator(&env, "release_funds")?;
        let key = escrow_key(task_id.clone(), node_id.clone());
        let mut record = read_record(&env, &key)?;
        if record.status != EscrowStatus::Locked {
            return Err(Error::EscrowAlreadyResolved);
        }
        Self::require_lock_period(&env, &task_id, &node_id, record.lock_ledger)?;
        if env.ledger().timestamp() >= record.expires_at {
            return Err(Error::EscrowExpired);
        }

        if let Some((platform, token_contract)) = Self::funding_config(&env) {
            record.status = EscrowStatus::Released;
            env.storage().persistent().set(&key, &record);
            let fee = Self::settle_funded(
                &env,
                &task_id,
                &node_id,
                &record,
                &platform,
                &token_contract,
            )?;
            emit_released(&env, &task_id, &node_id, record.amount - fee);
            return Ok(record);
        }

        let fee_amount = fee_split(record.amount, Self::get_platform_fee_bps(env.clone()));
        if fee_amount > 0 {
            let treasury = env
                .storage()
                .instance()
                .get::<_, Address>(&DataKey::Treasury)
                .ok_or(Error::TreasuryNotConfigured)?;
            if let Some(asset) = Self::funded_asset(&env, &task_id, &node_id) {
                token::Client::new(&env, &asset).transfer(
                    &env.current_contract_address(),
                    &treasury,
                    &fee_amount,
                );
            }
            let total: i128 = env
                .storage()
                .instance()
                .get(&DataKey::TotalFeesCollected)
                .unwrap_or(0);
            env.storage()
                .instance()
                .set(&DataKey::TotalFeesCollected, &(total + fee_amount));
            env.events().publish(
                (Symbol::new(&env, "platform_fee_collected"),),
                PlatformFeeCollectedEvent {
                    task_id: task_id.clone(),
                    agent_id: record.agent.clone(),
                    fee_amount,
                    treasury_address: treasury,
                    ledger: env.ledger().sequence(),
                },
            );
        }

        if let Some(asset) = Self::funded_asset(&env, &task_id, &node_id) {
            token::Client::new(&env, &asset).transfer(
                &env.current_contract_address(),
                &record.agent.clone(),
                &(record.amount - fee_amount),
            );
        }
        record.status = EscrowStatus::Released;
        env.storage().persistent().set(&key, &record);
        emit_released(&env, &task_id, &node_id, record.amount - fee_amount);
        Ok(record)
    }

    /// Refund the locked funds back to the submitter.
    ///
    /// The coordinator may call this once the two-ledger lock window has passed.
    /// After the escrow timeout, anyone may trigger the auto-refund.
    pub fn refund_funds(env: Env, task_id: Symbol, node_id: Symbol) -> Result<EscrowRecord, Error> {
        let key = escrow_key(task_id.clone(), node_id.clone());
        let record = read_record(&env, &key)?;
        if env.ledger().timestamp() < record.expires_at {
            Self::require_coordinator(&env, "refund_funds")?;
        }
        Self::settle_refund(&env, &task_id, &node_id, record)
    }

    /// Refund a custodied escrow when the authorized task store enforces an SLA.
    pub fn refund(
        env: Env,
        task_id: Symbol,
        node_id: Symbol,
        submitter: Address,
        agent: Address,
    ) -> Result<(), Error> {
        let task_store: Address = env
            .storage()
            .instance()
            .get(&DataKey::SlaCaller)
            .ok_or(Error::Unauthorized)?;
        task_store.require_auth();
        let key = escrow_key(task_id.clone(), node_id.clone());
        let record = read_record(&env, &key)?;
        if record.submitter != submitter || record.agent != agent {
            return Err(Error::EscrowMismatch);
        }
        Self::settle_refund(&env, &task_id, &node_id, record)?;
        Ok(())
    }

    /// Read the current escrow record without mutating it.
    pub fn get_escrow(env: Env, task_id: Symbol, node_id: Symbol) -> Result<EscrowRecord, Error> {
        read_record(&env, &escrow_key(task_id, node_id))
    }

    // ── Legacy single-node API ───────────────────────────────────────────

    /// Lock funds in escrow for a task under the legacy single-node key.
    pub fn lock(
        env: Env,
        task_id: Symbol,
        submitter: Address,
        agent: Address,
        amount: i128,
    ) -> Result<(), Error> {
        let node_id = Symbol::new(&env, LEGACY_NODE_ID);
        Self::lock_funds(
            env.clone(),
            task_id.clone(),
            node_id,
            submitter.clone(),
            agent,
            amount,
        )?;
        env.events().publish(
            (symbol_short!("escrow"), symbol_short!("fnd_lock")),
            FundsLockedEvent {
                task_id,
                submitter,
                amount,
            },
        );
        Ok(())
    }

    /// Release legacy single-node escrow funds to the agent.
    pub fn release(env: Env, task_id: Symbol, caller: Address) -> Result<(), Error> {
        let node_id = Symbol::new(&env, LEGACY_NODE_ID);
        let key = escrow_key(task_id.clone(), node_id.clone());
        let record = read_record(&env, &key)?;
        if record.status != EscrowStatus::Locked {
            return Err(Error::AlreadySettled);
        }
        let coordinator = Self::read_coordinator(&env)?;
        let governance = env.storage().instance().get(&DataKey::Governance);
        if caller != record.submitter
            && caller != coordinator
            && Some(caller.clone()) != governance
        {
            return Err(Error::Unauthorized);
        }
        caller.require_auth();
        Self::require_lock_period(&env, &task_id, &node_id, record.lock_ledger)?;
        let mut record = record;
        record.status = EscrowStatus::Released;
        env.storage().persistent().set(&key, &record);
        if let Some(asset) = Self::funded_asset(&env, &task_id, &node_id) {
            token::Client::new(&env, &asset).transfer(
                &env.current_contract_address(),
                &record.agent.clone(),
                &record.amount,
            );
        }
        env.events().publish(
            (symbol_short!("escrow"), symbol_short!("fnd_rels")),
            FundsReleasedEvent {
                task_id,
                agent: record.agent,
                amount: record.amount,
            },
        );
        Ok(())
    }

    /// Refund legacy single-node escrow funds to the submitter.
    pub fn refund_legacy(env: Env, task_id: Symbol, caller: Address) -> Result<(), Error> {
        let node_id = Symbol::new(&env, LEGACY_NODE_ID);
        let key = escrow_key(task_id.clone(), node_id.clone());
        let record = read_record(&env, &key)?;
        if record.status != EscrowStatus::Locked {
            return Err(Error::AlreadySettled);
        }
        let coordinator = Self::read_coordinator(&env)?;
        let governance = env.storage().instance().get(&DataKey::Governance);
        if caller != record.submitter
            && caller != coordinator
            && Some(caller.clone()) != governance
        {
            return Err(Error::Unauthorized);
        }
        caller.require_auth();
        let refund_amount = record.amount;
        Self::settle_refund(&env, &task_id, &node_id, record)?;
        env.events().publish(
            (symbol_short!("escrow"), symbol_short!("fnd_rfds")),
            FundsRefundedEvent {
                task_id,
                submitter: caller,
                amount: refund_amount,
            },
        );
        Ok(())
    }

    /// Read a legacy single-node escrow record, if present.
    pub fn get_task_escrow(env: Env, task_id: Symbol) -> Option<EscrowRecord> {
        let node_id = Symbol::new(&env, LEGACY_NODE_ID);
        env.storage().persistent().get(&escrow_key(task_id, node_id))
    }

    // ── Internals ────────────────────────────────────────────────────────

    fn read_coordinator(env: &Env) -> Result<Address, Error> {
        env.storage()
            .instance()
            .get(&DataKey::Coordinator)
            .ok_or(Error::NotInitialized)
    }

    /// Authorize the stored coordinator for `function`.
    ///
    /// When an authorization registry is configured it must approve the
    /// coordinator first; `require_auth` on the coordinator address always
    /// runs so no other contract can impersonate the coordinator.
    fn require_coordinator(env: &Env, function: &str) -> Result<(), Error> {
        let coordinator = Self::read_coordinator(env)?;
        if let Some(registry) = env
            .storage()
            .instance()
            .get::<_, Address>(&DataKey::AuthRegistry)
        {
            if !registry_allows(env, &registry, &coordinator, function) {
                return Err(Error::Unauthorized);
            }
        }
        coordinator.require_auth();
        Ok(())
    }

    fn require_pause_authority(env: &Env) -> Result<Address, Error> {
        let authority = env
            .storage()
            .instance()
            .get::<_, Address>(&DataKey::Governance)
            .or_else(|| env.storage().instance().get(&DataKey::Coordinator))
            .ok_or(Error::NotInitialized)?;
        authority.require_auth();
        Ok(authority)
    }

    fn require_lock_period(
        env: &Env,
        task_id: &Symbol,
        node_id: &Symbol,
        lock_ledger: u32,
    ) -> Result<(), Error> {
        let attempted_release_ledger = env.ledger().sequence();
        if attempted_release_ledger.saturating_sub(lock_ledger) < 2 {
            env.events().publish(
                (
                    symbol_short!("escrow"),
                    Symbol::new(env, "flash_loan_attempt_detected"),
                ),
                FlashLoanAttemptDetected {
                    escrow_id: (task_id.clone(), node_id.clone()),
                    lock_ledger,
                    attempted_release_ledger,
                },
            );
            return Err(Error::MinimumLockPeriodNotMet);
        }
        Ok(())
    }

    fn funded_asset(env: &Env, task_id: &Symbol, node_id: &Symbol) -> Option<Address> {
        env.storage()
            .persistent()
            .get(&DataKey::FundedAsset(task_id.clone(), node_id.clone()))
    }

    fn funding_config(env: &Env) -> Option<(Address, Address)> {
        env.storage().instance().get(&DataKey::PlatformFunding)
    }

    fn settle_refund(
        env: &Env,
        task_id: &Symbol,
        node_id: &Symbol,
        mut record: EscrowRecord,
    ) -> Result<EscrowRecord, Error> {
        match record.status {
            EscrowStatus::Released => return Err(Error::EscrowAlreadyResolved),
            EscrowStatus::Refunded => return Ok(record),
            EscrowStatus::Locked => {}
        }
        Self::require_lock_period(env, task_id, node_id, record.lock_ledger)?;
        record.status = EscrowStatus::Refunded;
        let key = escrow_key(task_id.clone(), node_id.clone());
        env.storage().persistent().set(&key, &record);
        if let Some(asset) = Self::funded_asset(env, task_id, node_id) {
            token::Client::new(env, &asset).transfer(
                &env.current_contract_address(),
                &record.submitter,
                &record.amount,
            );
        }
        emit_refunded(env, task_id, node_id, record.amount);
        Ok(record)
    }

    fn settle_funded(
        env: &Env,
        task_id: &Symbol,
        node_id: &Symbol,
        record: &EscrowRecord,
        platform: &Address,
        token_contract: &Address,
    ) -> Result<i128, Error> {
        let escrow = env.current_contract_address();
        let bps: u32 = env.invoke_contract(
            platform,
            &Symbol::new(env, "get_fee_bps"),
            Vec::<Val>::new(env).into_val(env),
        );
        if bps > 500 {
            return Err(Error::InvalidFeeCollection);
        }
        let expected = fee_split(record.amount, bps);
        if expected > 0 {
            let treasury: Option<Address> = env.invoke_contract(
                platform,
                &Symbol::new(env, "get_treasury"),
                Vec::<Val>::new(env).into_val(env),
            );
            let treasury = treasury.ok_or(Error::TreasuryNotConfigured)?;
            env.authorize_as_current_contract(soroban_sdk::vec![
                env,
                InvokerContractAuthEntry::Contract(SubContractInvocation {
                    context: ContractContext {
                        contract: token_contract.clone(),
                        fn_name: symbol_short!("transfer"),
                        args: (&escrow, treasury, expected).into_val(env),
                    },
                    sub_invocations: Vec::new(env),
                }),
            ]);
        }
        let settlement_id = (task_id.clone(), node_id.clone()).to_xdr(env);
        let fee: i128 = env.invoke_contract(
            platform,
            &Symbol::new(env, "collect_fee"),
            (settlement_id, record.amount).into_val(env),
        );
        if fee != expected {
            return Err(Error::InvalidFeeCollection);
        }
        token::Client::new(env, token_contract).transfer(
            &escrow,
            &record.agent,
            &(record.amount - fee),
        );
        let total = Self::get_total_fees_collected(env.clone())
            .checked_add(fee)
            .ok_or(Error::InvalidAmount)?;
        env.storage()
            .instance()
            .set(&DataKey::TotalFeesCollected, &total);
        Ok(fee)
    }
}

#[cfg(test)]
mod test;
