//! # PaymentEscrow Integration Tests
//!
//! Covers the coordinator authorization model (issue #1040) plus the escrow
//! lifecycle: lock/release/refund, timeout auto-refund, platform fees, the
//! two-ledger lock window, and the governance pause path.

extern crate std;

use soroban_sdk::{
    testutils::{Address as _, Events as _, Ledger as _, LedgerInfo, MockAuth, MockAuthInvoke},
    Address, Env, IntoVal, Symbol,
};

use crate::{
    Error, EscrowRecord, EscrowStatus, PaymentEscrowContract, PaymentEscrowContractClient,
    ESCROW_TIMEOUT_SECS,
};

// ── Helpers ──────────────────────────────────────────────────────────────────

fn setup() -> (Env, PaymentEscrowContractClient<'static>, Address) {
    let env = Env::default();
    env.mock_all_auths();
    env.cost_estimate().budget().reset_unlimited();

    let contract_id = env.register(PaymentEscrowContract, ());
    let client = PaymentEscrowContractClient::new(&env, &contract_id);
    let coordinator = Address::generate(&env);

    client.initialize(&coordinator);
    (env, client, coordinator)
}

fn sym(env: &Env, s: &str) -> Symbol {
    Symbol::new(env, s)
}

fn advance_time(env: &Env, seconds: u64) {
    let mut info: LedgerInfo = env.ledger().get();
    info.timestamp += seconds;
    env.ledger().set(info);
}

fn advance_ledgers(env: &Env, ledgers: u32) {
    env.ledger()
        .with_mut(|ledger| ledger.sequence_number += ledgers);
}

fn lock(
    env: &Env,
    client: &PaymentEscrowContractClient<'_>,
    task: &str,
    node: &str,
    submitter: &Address,
    agent: &Address,
    amount: i128,
) {
    client.lock_funds(&sym(env, task), &sym(env, node), submitter, agent, &amount);
}

/// Count events emitted by `contract` whose two topic symbols match the pair.
fn count_topic_events(env: &Env, contract: &Address, topic1: &[u8], topic2: &[u8]) -> usize {
    env.events()
        .all()
        .filter_by_contract(contract)
        .events()
        .iter()
        .filter(|event| {
            let soroban_sdk::xdr::ContractEventBody::V0(body) = &event.body;
            body.topics.iter().any(|topic| match topic {
                soroban_sdk::xdr::ScVal::Symbol(name) => {
                    name.0.as_slice() == topic1 || name.0.as_slice() == topic2
                }
                _ => false,
            }) && body.topics.len() >= 2
        })
        .count()
}

// ── Initialization ───────────────────────────────────────────────────────────

#[test]
fn initialize_sets_coordinator() {
    let (env, client, coordinator) = setup();
    assert_eq!(client.get_coordinator(), Some(coordinator));
    let _ = env;
}

#[test]
fn initialize_cannot_be_called_twice() {
    let (_env, client, coordinator) = setup();
    assert_eq!(
        client.try_initialize(&coordinator),
        Err(Ok(Error::AlreadyInitialized))
    );
}

// ── Coordinator authorization (issue #1040) ──────────────────────────────────

#[test]
fn set_coordinator_requires_current_coordinator_auth() {
    let (env, client, coordinator) = setup();
    let replacement = Address::generate(&env);

    env.set_auths(&[]);
    assert!(client.try_set_coordinator(&replacement).is_err());
    assert_eq!(client.get_coordinator(), Some(coordinator));
}

#[test]
fn set_coordinator_updates_address_and_emits_event() {
    let (env, client, _coordinator) = setup();
    let replacement = Address::generate(&env);

    client.set_coordinator(&replacement);
    assert_eq!(client.get_coordinator(), Some(replacement.clone()));
    assert_eq!(
        count_topic_events(&env, &client.address, b"escrow", b"coord_upd"),
        1
    );

    client.set_coordinator(&replacement);
    assert_eq!(
        count_topic_events(&env, &client.address, b"escrow", b"coord_upd"),
        2
    );
}

#[test]
fn coordinator_entry_points_revert_without_auth() {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    let contract_id = env.register(PaymentEscrowContract, ());
    let client = PaymentEscrowContractClient::new(&env, &contract_id);
    let coordinator = Address::generate(&env);
    let attacker = Address::generate(&env);

    env.mock_auths(&[MockAuth {
        address: &coordinator,
        invoke: &MockAuthInvoke {
            contract: &contract_id,
            fn_name: "initialize",
            args: (&coordinator,).into_val(&env),
            sub_invokes: &[],
        },
    }]);
    client.initialize(&coordinator);

    env.mock_auths(&[MockAuth {
        address: &attacker,
        invoke: &MockAuthInvoke {
            contract: &contract_id,
            fn_name: "lock_funds",
            args: (
                sym(&env, "auth1"),
                sym(&env, "nodeA"),
                Address::generate(&env),
                Address::generate(&env),
                100_i128,
            )
                .into_val(&env),
            sub_invokes: &[],
        },
    }]);
    assert!(client
        .try_lock_funds(
            &sym(&env, "auth1"),
            &sym(&env, "nodeA"),
            &Address::generate(&env),
            &Address::generate(&env),
            &100_i128,
        )
        .is_err());
}

#[test]
fn coordinator_authorized_release_succeeds() {
    let (env, client, _coordinator) = setup();
    let submitter = Address::generate(&env);
    let agent = Address::generate(&env);
    lock(&env, &client, "auth2", "nodeA", &submitter, &agent, 250);
    advance_ledgers(&env, 2);

    let record = client.release_funds(&sym(&env, "auth2"), &sym(&env, "nodeA"));
    assert_eq!(record.status, EscrowStatus::Released);
}

// ── lock_funds ────────────────────────────────────────────────────────────────

#[test]
fn lock_funds_happy_path() {
    let (env, client, _coord) = setup();
    let submitter = Address::generate(&env);
    let agent = Address::generate(&env);

    lock(&env, &client, "task001", "nodeA", &submitter, &agent, 1_000_000);

    let record: EscrowRecord = client.get_escrow(&sym(&env, "task001"), &sym(&env, "nodeA"));
    assert_eq!(record.amount, 1_000_000);
    assert_eq!(record.submitter, submitter);
    assert_eq!(record.agent, agent);
    assert_eq!(record.status, EscrowStatus::Locked);
}

#[test]
fn lock_funds_records_correct_expiry() {
    let (env, client, _coord) = setup();
    let now = env.ledger().timestamp();
    let submitter = Address::generate(&env);
    let agent = Address::generate(&env);

    lock(&env, &client, "task002", "nodeA", &submitter, &agent, 500_000);

    let record = client.get_escrow(&sym(&env, "task002"), &sym(&env, "nodeA"));
    assert_eq!(record.locked_at, now);
    assert_eq!(record.expires_at, now + ESCROW_TIMEOUT_SECS);
}

#[test]
fn lock_funds_duplicate_lock_rejected() {
    let (env, client, _coord) = setup();
    let submitter = Address::generate(&env);
    let agent = Address::generate(&env);
    lock(&env, &client, "task004", "nodeA", &submitter, &agent, 1_000);

    assert_eq!(
        client.try_lock_funds(
            &sym(&env, "task004"),
            &sym(&env, "nodeA"),
            &submitter,
            &agent,
            &1_000,
        ),
        Err(Ok(Error::AlreadyLocked))
    );
}

#[test]
fn lock_funds_zero_and_negative_amounts_rejected() {
    let (env, client, _coord) = setup();
    let submitter = Address::generate(&env);
    let agent = Address::generate(&env);

    for amount in [0_i128, -100_i128] {
        assert_eq!(
            client.try_lock_funds(
                &sym(&env, "task_amt"),
                &sym(&env, "nodeA"),
                &submitter,
                &agent,
                &amount,
            ),
            Err(Ok(Error::InvalidAmount))
        );
    }
}

// ── release_funds / refund_funds ─────────────────────────────────────────────

#[test]
fn release_funds_happy_path() {
    let (env, client, _coord) = setup();
    let submitter = Address::generate(&env);
    let agent = Address::generate(&env);
    lock(&env, &client, "task006", "nodeA", &submitter, &agent, 2_000_000);
    advance_ledgers(&env, 2);

    let record = client.release_funds(&sym(&env, "task006"), &sym(&env, "nodeA"));
    assert_eq!(record.amount, 2_000_000);
    assert_eq!(record.agent, agent);
    assert_eq!(record.status, EscrowStatus::Released);
    assert_eq!(
        client
            .get_escrow(&sym(&env, "task006"), &sym(&env, "nodeA"))
            .status,
        EscrowStatus::Released
    );
}

#[test]
fn refund_funds_happy_path() {
    let (env, client, _coord) = setup();
    let submitter = Address::generate(&env);
    let agent = Address::generate(&env);
    lock(&env, &client, "task008", "nodeA", &submitter, &agent, 3_000_000);
    advance_ledgers(&env, 2);

    let record = client.refund_funds(&sym(&env, "task008"), &sym(&env, "nodeA"));
    assert_eq!(record.amount, 3_000_000);
    assert_eq!(record.submitter, submitter);
    assert_eq!(record.status, EscrowStatus::Refunded);
    assert_eq!(
        client
            .get_escrow(&sym(&env, "task008"), &sym(&env, "nodeA"))
            .status,
        EscrowStatus::Refunded
    );
}

#[test]
fn settlement_of_missing_escrow_returns_not_found() {
    let (env, client, _coord) = setup();
    assert_eq!(
        client.try_release_funds(&sym(&env, "missing"), &sym(&env, "nodeA")),
        Err(Ok(Error::NotFound))
    );
    assert_eq!(
        client.try_refund_funds(&sym(&env, "missing"), &sym(&env, "nodeA")),
        Err(Ok(Error::NotFound))
    );
    assert_eq!(
        client.try_get_escrow(&sym(&env, "missing"), &sym(&env, "nodeA")),
        Err(Ok(Error::NotFound))
    );
}

// ── Timeout behavior ──────────────────────────────────────────────────────────

#[test]
fn auto_refund_after_timeout_needs_no_coordinator_auth() {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    let contract_id = env.register(PaymentEscrowContract, ());
    let client = PaymentEscrowContractClient::new(&env, &contract_id);
    let coordinator = Address::generate(&env);
    env.mock_all_auths();
    client.initialize(&coordinator);

    let submitter = Address::generate(&env);
    let agent = Address::generate(&env);
    lock(&env, &client, "taskTimeout", "nodeA", &submitter, &agent, 1_000_000);

    advance_time(&env, ESCROW_TIMEOUT_SECS + 1);
    advance_ledgers(&env, 2);

    env.set_auths(&[]);
    let record = client.refund_funds(&sym(&env, "taskTimeout"), &sym(&env, "nodeA"));
    assert_eq!(record.status, EscrowStatus::Refunded);
    assert_eq!(record.submitter, submitter);
}

#[test]
fn release_after_timeout_rejected() {
    let (env, client, _coord) = setup();
    let submitter = Address::generate(&env);
    let agent = Address::generate(&env);
    lock(&env, &client, "taskExpired", "nodeA", &submitter, &agent, 1_000_000);

    advance_time(&env, ESCROW_TIMEOUT_SECS + 1);
    advance_ledgers(&env, 2);

    assert_eq!(
        client.try_release_funds(&sym(&env, "taskExpired"), &sym(&env, "nodeA")),
        Err(Ok(Error::EscrowExpired))
    );
}

#[test]
fn release_before_timeout_succeeds() {
    let (env, client, _coord) = setup();
    let submitter = Address::generate(&env);
    let agent = Address::generate(&env);
    lock(&env, &client, "taskFresh", "nodeA", &submitter, &agent, 1_000_000);

    advance_time(&env, ESCROW_TIMEOUT_SECS - 1);
    advance_ledgers(&env, 2);

    let record = client.release_funds(&sym(&env, "taskFresh"), &sym(&env, "nodeA"));
    assert_eq!(record.status, EscrowStatus::Released);
}

// ── Events ───────────────────────────────────────────────────────────────────

#[test]
fn lifecycle_events_are_emitted_with_expected_topics() {
    let (env, client, _coord) = setup();
    let submitter = Address::generate(&env);
    let agent = Address::generate(&env);
    let contract = client.address.clone();

    lock(&env, &client, "taskEvt1", "nodeA", &submitter, &agent, 1_000);
    assert_eq!(count_topic_events(&env, &contract, b"escrow", b"locked"), 1);

    advance_ledgers(&env, 2);
    client.release_funds(&sym(&env, "taskEvt1"), &sym(&env, "nodeA"));
    assert_eq!(count_topic_events(&env, &contract, b"escrow", b"released"), 1);

    lock(&env, &client, "taskEvt2", "nodeA", &submitter, &agent, 1_000);
    advance_ledgers(&env, 2);
    client.refund_funds(&sym(&env, "taskEvt2"), &sym(&env, "nodeA"));
    assert_eq!(count_topic_events(&env, &contract, b"escrow", b"refunded"), 1);
}

// ── Independence of (task, node) escrows ──────────────────────────────────────

#[test]
fn multiple_escrows_are_independent() {
    let (env, client, _coord) = setup();
    let submitter = Address::generate(&env);
    let agent = Address::generate(&env);

    lock(&env, &client, "taskMulti", "nodeA", &submitter, &agent, 100);
    lock(&env, &client, "taskMulti", "nodeB", &submitter, &agent, 200);
    advance_ledgers(&env, 2);

    let released = client.release_funds(&sym(&env, "taskMulti"), &sym(&env, "nodeA"));
    let refunded = client.refund_funds(&sym(&env, "taskMulti"), &sym(&env, "nodeB"));
    assert_eq!(released.status, EscrowStatus::Released);
    assert_eq!(refunded.status, EscrowStatus::Refunded);
    assert_eq!(released.amount, 100);
    assert_eq!(refunded.amount, 200);
}

// ── Uninitialized contract ───────────────────────────────────────────────────

#[test]
fn operations_on_uninitialized_contract_fail() {
    let env = Env::default();
    env.mock_all_auths();
    env.cost_estimate().budget().reset_unlimited();
    let contract_id = env.register(PaymentEscrowContract, ());
    let client = PaymentEscrowContractClient::new(&env, &contract_id);

    assert_eq!(
        client.try_lock_funds(
            &sym(&env, "taskUninit"),
            &sym(&env, "nodeA"),
            &Address::generate(&env),
            &Address::generate(&env),
            &100_i128,
        ),
        Err(Ok(Error::NotInitialized))
    );
}

// ── Platform fees (issue #412) ────────────────────────────────────────────────

#[test]
fn platform_fee_collection_and_accounting() {
    let (env, client, _coord) = setup();
    let treasury = Address::generate(&env);
    let submitter = Address::generate(&env);
    let agent = Address::generate(&env);

    client.set_treasury(&treasury);
    assert_eq!(client.get_treasury(), Some(treasury));
    client.set_platform_fee_bps(&100);
    assert_eq!(client.get_platform_fee_bps(), 100);

    lock(&env, &client, "taskFee1", "nodeA", &submitter, &agent, 1_000_000_000);
    advance_ledgers(&env, 2);
    let record = client.release_funds(&sym(&env, "taskFee1"), &sym(&env, "nodeA"));
    assert_eq!(record.status, EscrowStatus::Released);
    assert_eq!(client.get_total_fees_collected(), 10_000_000_i128);
    assert_eq!(
        count_topic_events(&env, &client.address, b"platform_fee_collected", b""),
        1
    );
}

#[test]
fn zero_fee_does_not_block_payment() {
    let (env, client, _coord) = setup();
    let submitter = Address::generate(&env);
    let agent = Address::generate(&env);

    client.set_platform_fee_bps(&0);
    lock(&env, &client, "taskZeroFee", "nodeA", &submitter, &agent, 500_000);
    advance_ledgers(&env, 2);
    let record = client.release_funds(&sym(&env, "taskZeroFee"), &sym(&env, "nodeA"));
    assert_eq!(record.status, EscrowStatus::Released);
    assert_eq!(client.get_total_fees_collected(), 0);
}

// ── Two-ledger lock window ───────────────────────────────────────────────────

#[test]
fn release_and_refund_require_two_ledgers() {
    let (env, client, _coord) = setup();
    let task = sym(&env, "delay");
    let release_node = sym(&env, "release");
    let refund_node = sym(&env, "refund");
    let submitter = Address::generate(&env);
    let agent = Address::generate(&env);

    for node in [&release_node, &refund_node] {
        client.lock_funds(&task, node, &submitter, &agent, &100);
        assert_eq!(
            client.get_escrow(&task, node).lock_ledger,
            env.ledger().sequence()
        );
    }

    for _ in 0..2 {
        assert_eq!(
            client.try_release_funds(&task, &release_node),
            Err(Ok(Error::MinimumLockPeriodNotMet)),
        );
        assert_eq!(
            client.try_refund_funds(&task, &refund_node),
            Err(Ok(Error::MinimumLockPeriodNotMet)),
        );
        assert!(env.host().get_events().unwrap().0.iter().any(|entry| {
            use soroban_sdk::xdr::{ContractEventBody, ScVal};
            let ContractEventBody::V0(body) = &entry.event.body;
            entry.failed_call
                && body.topics.iter().any(|topic| {
                    matches!(
                        topic,
                        ScVal::Symbol(name) if name.0.as_slice() == b"flash_loan_attempt_detected"
                    )
                })
        }));
        advance_ledgers(&env, 1);
    }

    assert_eq!(
        client.release_funds(&task, &release_node).status,
        EscrowStatus::Released
    );
    assert_eq!(
        client.refund_funds(&task, &refund_node).status,
        EscrowStatus::Refunded
    );
}

// ── Governance pause ──────────────────────────────────────────────────────────

#[test]
fn pause_cycle_blocks_locks_but_not_settlement() {
    let (env, client, _coordinator) = setup();
    let governance = Address::generate(&env);
    let submitter = Address::generate(&env);
    let agent = Address::generate(&env);
    let release_task = sym(&env, "pause_release");
    let refund_task = sym(&env, "pause_refund");

    client.set_governance(&governance);
    assert_eq!(client.get_governance(), Some(governance));
    assert!(!client.get_pause_state());

    client.pause();
    assert!(client.get_pause_state());
    assert_eq!(
        client.try_lock(&release_task, &submitter, &agent, &1_000_i128),
        Err(Ok(Error::ContractPaused))
    );

    // A locked escrow still settles while the contract is paused.
    client.lock(&release_task, &submitter, &agent, &1_000_i128);
    client.pause();
    advance_ledgers(&env, 2);
    client.release(&release_task, &submitter);
    assert_eq!(
        client.get_task_escrow(&release_task).unwrap().status,
        EscrowStatus::Released
    );

    client.lock(&refund_task, &submitter, &agent, &1_000_i128);
    client.pause();
    client.refund_legacy(&refund_task, &submitter);
    assert_eq!(
        client.get_task_escrow(&refund_task).unwrap().status,
        EscrowStatus::Refunded
    );

    client.unpause();
    assert!(!client.get_pause_state());
}

#[test]
fn pause_authority_defaults_to_coordinator_when_governance_unset() {
    let (env, client, _coordinator) = setup();
    client.pause();
    assert!(client.get_pause_state());
    client.unpause();
    assert_eq!(client.get_governance(), None);
    let _ = env;
}
