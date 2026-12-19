//! Unit tests for the capability staking contract.

extern crate std;

use crate::{CapabilityStakingContract, CapabilityStakingContractClient};

// ─── Bond lifecycle ──────────────────────────────────────────────────────────

mod lifecycle {
    use super::*;
    use crate::{DataKey, DEFAULT_MIN_STAKE_STROOPS, UNBONDING_PERIOD_LEDGERS};
    use soroban_sdk::{
        testutils::{Address as _, Ledger as _},
        token, Address, Env, Symbol,
    };
    fn setup() -> (
        Env,
        CapabilityStakingContractClient<'static>,
        Address,
        Address,
        Address,
    ) {
        let env = Env::default();
        env.mock_all_auths();
        env.cost_estimate().budget().reset_unlimited();

        let contract_id = env.register(CapabilityStakingContract, ());
        let client = CapabilityStakingContractClient::new(&env, &contract_id);

        let admin = Address::generate(&env);
        let treasury = Address::generate(&env);
        let asset = env
            .register_stellar_asset_contract_v2(admin.clone())
            .address();

        client.initialize(&admin, &treasury, &asset);
        (env, client, admin, treasury, asset)
    }

    fn sym(env: &Env, s: &str) -> Symbol {
        Symbol::new(env, s)
    }

    #[test]
    fn initialize_sets_admin_and_treasury() {
        let (_env, _client, _admin, _treasury, _asset) = setup();
    }

    #[test]
    #[should_panic(expected = "already initialized")]
    fn initialize_twice_panics() {
        let (env, client, admin, treasury, asset) = setup();
        client.initialize(&admin, &treasury, &asset);
        let _ = env;
    }

    #[test]
    fn get_min_stake_returns_default_when_not_configured() {
        let (env, client, _admin, _treasury, _asset) = setup();
        assert_eq!(
            client.get_min_stake(&sym(&env, "research")),
            DEFAULT_MIN_STAKE_STROOPS
        );
    }

    #[test]
    fn set_and_get_min_stake() {
        let (env, client, _admin, _treasury, _asset) = setup();
        let cap = sym(&env, "coding");
        let custom_min: i128 = 200_000_000;
        client.set_min_stake(&cap, &custom_min);
        assert_eq!(client.get_min_stake(&cap), custom_min);
    }

    #[test]
    fn stake_bond_happy_path() {
        let (env, client, _admin, _treasury, _asset) = setup();
        let owner = Address::generate(&env);
        let agent_id = sym(&env, "agent01");
        let capability = sym(&env, "research");
        let amount: i128 = DEFAULT_MIN_STAKE_STROOPS;

        client.stake_bond(&owner, &agent_id, &capability, &amount);

        let record = client.get_stake(&agent_id, &capability).unwrap();
        assert_eq!(record.agent_id, agent_id);
        assert_eq!(record.capability, capability);
        assert_eq!(record.amount_stroops, amount);
        assert!(record.unbonding_since.is_none());
    }

    #[test]
    fn stake_bond_above_minimum_succeeds() {
        let (env, client, _admin, _treasury, _asset) = setup();
        let owner = Address::generate(&env);
        let agent_id = sym(&env, "agent02");
        let capability = sym(&env, "coding");
        let amount: i128 = DEFAULT_MIN_STAKE_STROOPS * 5;

        client.stake_bond(&owner, &agent_id, &capability, &amount);

        let record = client.get_stake(&agent_id, &capability).unwrap();
        assert_eq!(record.amount_stroops, amount);
    }

    #[test]
    #[should_panic(expected = "stake below minimum")]
    fn stake_bond_below_minimum_panics() {
        let (env, client, _admin, _treasury, _asset) = setup();
        let owner = Address::generate(&env);
        let agent_id = sym(&env, "agent03");
        let capability = sym(&env, "risk");
        let amount: i128 = DEFAULT_MIN_STAKE_STROOPS - 1;

        client.stake_bond(&owner, &agent_id, &capability, &amount);
    }

    #[test]
    fn stake_record_captures_ledger_sequence() {
        let (env, client, _admin, _treasury, _asset) = setup();
        let owner = Address::generate(&env);
        let agent_id = sym(&env, "agent06");
        let capability = sym(&env, "coding");
        let amount: i128 = 200_000_000;

        env.ledger().with_mut(|li| {
            li.sequence_number = 42;
        });
        client.stake_bond(&owner, &agent_id, &capability, &amount);

        let record = client.get_stake(&agent_id, &capability).unwrap();
        assert_eq!(record.staked_at, 42_u64);
    }

    #[test]
    fn is_sufficiently_staked_reflects_minimum() {
        let (env, client, _admin, _treasury, _asset) = setup();
        let owner = Address::generate(&env);
        let agent_id = sym(&env, "agent04");
        let capability = sym(&env, "design");

        assert!(!client.is_sufficiently_staked(&agent_id, &capability));

        client.stake_bond(&owner, &agent_id, &capability, &DEFAULT_MIN_STAKE_STROOPS);
        assert!(client.is_sufficiently_staked(&agent_id, &capability));
    }

    #[test]
    fn is_sufficiently_staked_honours_custom_minimum() {
        let (env, client, _admin, _treasury, _asset) = setup();
        let capability = sym(&env, "report");
        let custom_min: i128 = 500_000_000;
        client.set_min_stake(&capability, &custom_min);

        let owner = Address::generate(&env);
        let agent_id = sym(&env, "agent05");

        client.stake_bond(&owner, &agent_id, &capability, &custom_min);
        assert!(client.is_sufficiently_staked(&agent_id, &capability));
    }

    #[test]
    fn unstake_bond_removes_stake_and_creates_unbonding_record() {
        let (env, client, _admin, _treasury, _asset) = setup();
        let owner = Address::generate(&env);
        let agent_id = sym(&env, "agent07");
        let capability = sym(&env, "research");
        let amount: i128 = DEFAULT_MIN_STAKE_STROOPS;

        env.ledger().with_mut(|li| li.sequence_number = 100);
        client.stake_bond(&owner, &agent_id, &capability, &amount);
        env.ledger().with_mut(|li| li.sequence_number = 200);
        client.unstake_bond(&owner, &agent_id, &capability);

        assert!(client.get_stake(&agent_id, &capability).is_none());
        let unbonding = client.get_unbonding(&agent_id, &capability).unwrap();
        assert_eq!(unbonding.amount_stroops, amount);
        assert_eq!(unbonding.unbonding_since, 200_u64);
        assert_eq!(
            unbonding.claimable_at,
            200_u64 + UNBONDING_PERIOD_LEDGERS as u64
        );
    }

    #[test]
    #[should_panic(expected = "stake not found")]
    fn unstake_bond_without_stake_panics() {
        let (env, client, _admin, _treasury, _asset) = setup();
        let owner = Address::generate(&env);
        let agent_id = sym(&env, "ghost");
        let capability = sym(&env, "research");
        client.unstake_bond(&owner, &agent_id, &capability);
    }

    #[test]
    #[should_panic(expected = "unbonding period not elapsed")]
    fn claim_unbonded_before_period_panics() {
        let (env, client, _admin, _treasury, _asset) = setup();
        let owner = Address::generate(&env);
        let agent_id = sym(&env, "agent08");
        let capability = sym(&env, "risk");
        let amount: i128 = DEFAULT_MIN_STAKE_STROOPS;

        env.ledger().with_mut(|li| li.sequence_number = 1000);
        client.stake_bond(&owner, &agent_id, &capability, &amount);
        client.unstake_bond(&owner, &agent_id, &capability);

        env.ledger().with_mut(|li| {
            li.sequence_number = 1000 + UNBONDING_PERIOD_LEDGERS / 2;
        });
        client.claim_unbonded(&owner, &agent_id, &capability);
    }

    #[test]
    fn claim_unbonded_after_period_succeeds() {
        let (env, client, _admin, _treasury, _asset) = setup();
        let owner = Address::generate(&env);
        let agent_id = sym(&env, "agent09");
        let capability = sym(&env, "design");
        let amount: i128 = DEFAULT_MIN_STAKE_STROOPS;

        env.ledger().with_mut(|li| li.sequence_number = 1000);
        client.stake_bond(&owner, &agent_id, &capability, &amount);
        client.unstake_bond(&owner, &agent_id, &capability);

        env.ledger().with_mut(|li| {
            li.sequence_number = 1000 + UNBONDING_PERIOD_LEDGERS + 1;
        });
        client.claim_unbonded(&owner, &agent_id, &capability);
        assert!(client.get_unbonding(&agent_id, &capability).is_none());
    }

    #[test]
    fn claim_unbonded_exactly_at_claimable_at_succeeds() {
        let (env, client, _admin, _treasury, _asset) = setup();
        let owner = Address::generate(&env);
        let agent_id = sym(&env, "agent10");
        let capability = sym(&env, "report");
        let amount: i128 = DEFAULT_MIN_STAKE_STROOPS;

        env.ledger().with_mut(|li| li.sequence_number = 500);
        client.stake_bond(&owner, &agent_id, &capability, &amount);
        client.unstake_bond(&owner, &agent_id, &capability);

        env.ledger().with_mut(|li| {
            li.sequence_number = 500 + UNBONDING_PERIOD_LEDGERS;
        });
        client.claim_unbonded(&owner, &agent_id, &capability);
        assert!(client.get_unbonding(&agent_id, &capability).is_none());
    }

    #[test]
    fn slash_bond_removes_active_stake() {
        let (env, client, _admin, _treasury, _asset) = setup();
        let owner = Address::generate(&env);
        let agent_id = sym(&env, "badagent");
        let capability = sym(&env, "research");
        let amount: i128 = DEFAULT_MIN_STAKE_STROOPS * 2;

        client.stake_bond(&owner, &agent_id, &capability, &amount);
        assert!(client.get_stake(&agent_id, &capability).is_some());

        client.slash_bond(&agent_id, &capability, &sym(&env, "fraud"));

        assert!(client.get_stake(&agent_id, &capability).is_none());
        assert!(!client.is_sufficiently_staked(&agent_id, &capability));
    }

    #[test]
    fn slash_bond_removes_unbonding_record() {
        let (env, client, _admin, _treasury, _asset) = setup();
        let owner = Address::generate(&env);
        let agent_id = sym(&env, "badagent2");
        let capability = sym(&env, "coding");
        let amount: i128 = DEFAULT_MIN_STAKE_STROOPS;

        env.ledger().with_mut(|li| li.sequence_number = 100);
        client.stake_bond(&owner, &agent_id, &capability, &amount);
        client.unstake_bond(&owner, &agent_id, &capability);
        assert!(client.get_unbonding(&agent_id, &capability).is_some());

        client.slash_bond(&agent_id, &capability, &sym(&env, "abuse"));

        assert!(client.get_unbonding(&agent_id, &capability).is_none());
    }

    #[test]
    #[should_panic(expected = "stake not found")]
    fn slash_bond_without_stake_panics() {
        let (env, client, _admin, _treasury, _asset) = setup();
        let agent_id = sym(&env, "ghostagt");
        let capability = sym(&env, "risk");
        client.slash_bond(&agent_id, &capability, &sym(&env, "test"));
    }

    #[test]
    fn multiple_agents_and_capabilities_are_isolated() {
        let (env, client, _admin, _treasury, _asset) = setup();
        let owner_a = Address::generate(&env);
        let owner_b = Address::generate(&env);
        let agent_a = sym(&env, "agentA");
        let agent_b = sym(&env, "agentB");
        let capability = sym(&env, "coding");

        client.stake_bond(&owner_a, &agent_a, &capability, &DEFAULT_MIN_STAKE_STROOPS);
        client.stake_bond(
            &owner_b,
            &agent_b,
            &capability,
            &(DEFAULT_MIN_STAKE_STROOPS * 3),
        );

        assert_eq!(
            client
                .get_stake(&agent_a, &capability)
                .unwrap()
                .amount_stroops,
            DEFAULT_MIN_STAKE_STROOPS
        );
        assert_eq!(
            client
                .get_stake(&agent_b, &capability)
                .unwrap()
                .amount_stroops,
            DEFAULT_MIN_STAKE_STROOPS * 3
        );
    }

    #[test]
    fn voting_stake_moves_tokens_and_records_history() {
        let (env, client, _admin, _treasury, asset) = setup();
        let owner = Address::generate(&env);
        let agent_id = sym(&env, "voter");
        let capability = sym(&env, "research");
        let amount: i128 = DEFAULT_MIN_STAKE_STROOPS;

        let mint = token::StellarAssetClient::new(&env, &asset);
        mint.mint(&owner, &amount);
        let tokens = token::Client::new(&env, &asset);

        client.enable_voting_stake();
        client.stake_bond(&owner, &agent_id, &capability, &amount);

        assert_eq!(tokens.balance(&owner), 0);
        let ledger = env.ledger().sequence().saturating_add(1);
        assert!(client.get_voting_power_at(&owner, &ledger) > 0);
        assert!(client.get_total_voting_power_at(&ledger) > 0);

        env.ledger().with_mut(|li| li.sequence_number += 5);
        client.unstake_bond(&owner, &agent_id, &capability);
        let settled = env.ledger().sequence().saturating_add(1);
        assert_eq!(client.get_voting_power_at(&owner, &settled), 0);

        env.ledger().with_mut(|li| {
            li.sequence_number += UNBONDING_PERIOD_LEDGERS + 1;
        });
        client.claim_unbonded(&owner, &agent_id, &capability);
        assert_eq!(tokens.balance(&owner), amount);
    }

    #[test]
    fn unbonding_period_constant_matches_seven_days() {
        let expected: u32 = 7 * 24 * 3600 / 5;
        assert_eq!(UNBONDING_PERIOD_LEDGERS, expected);
    }

    #[test]
    fn storage_keys_round_trip_through_direct_access() {
        let (env, client, contract_id, _admin, _treasury, _asset) = {
            let (env, client, admin, treasury, asset) = setup();
            let id = env.register(CapabilityStakingContract, ());
            (env, client, id, admin, treasury, asset)
        };
        let agent = Address::generate(&env);
        let key = DataKey::OwnStake(agent.clone());
        env.as_contract(&contract_id, || {
            env.storage().persistent().set(&key, &42_i128);
        });
        client.fund_stake(&agent, &1);
        assert_eq!(client.get_effective_stake(&agent), 43_i128);
    }
}

// ─── Delegation (issue #1036) ────────────────────────────────────────────────

mod delegation {
    use super::*;
    use crate::{
        DataKey, Error, DELEGATION_COOLDOWN_SECS, MAX_DELEGATEES_PER_DELEGATOR,
        MAX_DELEGATORS_PER_DELEGATEE,
    };
    use soroban_sdk::{
        contract, contractimpl, symbol_short,
        testutils::{Address as _, Events as _, Ledger as _},
        token, Address, Bytes, Env, IntoVal, Symbol,
    };

    fn count_topic_events(env: &Env, contract: &Address, action: &str) -> usize {
        let expected = soroban_sdk::vec![
            env,
            symbol_short!("staking").into_val(env),
            Symbol::new(env, action).into_val(env),
        ];
        env.events()
            .all()
            .iter()
            .filter(|(emitter, topics, _)| emitter == contract && *topics == expected)
            .count()
    }

    #[contract]
    struct RegistryFixture;

    #[contractimpl]
    impl RegistryFixture {
        pub fn get_agent_owner(env: Env, agent: Symbol) -> Option<Address> {
            env.storage().instance().get(&agent)
        }
    }

    fn setup() -> (
        Env,
        CapabilityStakingContractClient<'static>,
        Address,
        Address,
        Address,
        Symbol,
    ) {
        let env = Env::default();
        env.mock_all_auths();
        env.cost_estimate().budget().reset_unlimited();

        let agent_owner = Address::generate(&env);
        let treasury = Address::generate(&env);
        let admin = Address::generate(&env);
        let asset = env
            .register_stellar_asset_contract_v2(admin.clone())
            .address();

        let contract_id = env.register(CapabilityStakingContract, ());
        let client = CapabilityStakingContractClient::new(&env, &contract_id);
        let registry = env.register(RegistryFixture, ());
        let agent = symbol_short!("agent");
        env.as_contract(&registry, || {
            env.storage().instance().set(&agent, &agent_owner)
        });

        client.initialize(&admin, &treasury, &asset);
        client.set_registry(&registry);
        client.set_dispute_resolution(&admin);
        client.bind_agent(&agent_owner, &agent);
        (env, client, agent_owner, asset, treasury, agent)
    }

    fn fund(
        env: &Env,
        client: &CapabilityStakingContractClient<'_>,
        asset: &Address,
        owner: &Address,
        amount: i128,
    ) {
        token::StellarAssetClient::new(env, asset).mint(owner, &amount);
        client.fund_stake(owner, &amount);
    }

    fn bind_second_agent(
        env: &Env,
        client: &CapabilityStakingContractClient<'_>,
        registry: &Address,
        owner: &Address,
        name: &Symbol,
    ) {
        let registry = registry.clone();
        let owner = owner.clone();
        let name = name.clone();
        env.as_contract(&registry, || {
            env.storage().instance().set(&name, &owner);
        });
        client.bind_agent(&owner, &name);
    }

    #[test]
    fn delegated_stake_counts_toward_delegatee_bond() {
        let (env, client, agent_owner, asset, _treasury, agent) = setup();
        fund(&env, &client, &asset, &agent_owner, 60);
        let contributors = [
            Address::generate(&env),
            Address::generate(&env),
            Address::generate(&env),
        ];
        for (owner, amount) in contributors.iter().zip([10, 20, 10]) {
            fund(&env, &client, &asset, owner, amount);
            client.delegate_stake(owner, &agent_owner, &amount);
            assert_eq!(client.get_effective_stake(owner), 0_i128);
        }

        assert_eq!(client.get_effective_stake(&agent_owner), 100_i128);
        assert_eq!(client.get_delegations(&agent_owner).len(), 3);

        let capability = symbol_short!("research");
        client.set_min_stake(&capability, &100);
        assert!(client.is_sufficiently_staked(&agent, &capability));
        client.set_min_stake(&capability, &101);
        assert!(!client.is_sufficiently_staked(&agent, &capability));
    }

    #[test]
    fn delegation_and_revocation_events_are_emitted() {
        let (env, client, agent_owner, asset, _treasury, _agent) = setup();
        let contract = client.address.clone();
        let delegator = Address::generate(&env);
        fund(&env, &client, &asset, &delegator, 10);

        client.delegate_stake(&delegator, &agent_owner, &10);
        assert_eq!(count_topic_events(&env, &contract, "delegated"), 1);

        client.revoke_delegation(&delegator, &agent_owner);
        assert_eq!(count_topic_events(&env, &contract, "revoked"), 1);
        assert_eq!(count_topic_events(&env, &contract, "unbonding"), 0);
    }

    #[test]
    fn revoke_returns_funds_after_cooldown() {
        let (env, client, agent_owner, asset, _treasury, _agent) = setup();
        let delegator = Address::generate(&env);
        fund(&env, &client, &asset, &delegator, 30);
        client.delegate_stake(&delegator, &agent_owner, &30);
        assert_eq!(client.get_effective_stake(&agent_owner), 30_i128);

        client.revoke_delegation(&delegator, &agent_owner);
        assert_eq!(client.get_delegations(&agent_owner).len(), 0);
        assert_eq!(
            client.try_claim_undelegated(&delegator, &agent_owner),
            Err(Ok(Error::UnbondingPeriodActive))
        );

        env.ledger().set_timestamp(DELEGATION_COOLDOWN_SECS);
        assert_eq!(client.claim_undelegated(&delegator, &agent_owner), 30_i128);
        assert_eq!(client.get_effective_stake(&delegator), 30_i128);
        assert_eq!(count_topic_events(&env, &client.address, "revoked"), 1);
    }

    #[test]
    fn partial_undelegation_keeps_remaining_attribution() {
        let (env, client, agent_owner, asset, _treasury, _agent) = setup();
        let delegator = Address::generate(&env);
        fund(&env, &client, &asset, &delegator, 20);
        client.delegate_stake(&delegator, &agent_owner, &20);

        client.undelegate_stake(&delegator, &agent_owner, &8);
        let records = client.get_delegations(&agent_owner);
        assert_eq!(records.len(), 1);
        assert_eq!(records.get(0).unwrap().amount, 12);
        assert_eq!(client.get_effective_stake(&agent_owner), 12_i128);

        env.ledger().set_timestamp(DELEGATION_COOLDOWN_SECS);
        assert_eq!(client.claim_undelegated(&delegator, &agent_owner), 8);
        assert_eq!(client.get_effective_stake(&delegator), 8_i128);
    }

    #[test]
    fn delegations_reject_invalid_inputs() {
        let (env, client, agent_owner, asset, _treasury, agent) = setup();
        let delegator = Address::generate(&env);
        fund(&env, &client, &asset, &delegator, 10);

        assert_eq!(
            client.try_delegate_stake(&delegator, &agent_owner, &0),
            Err(Ok(Error::InvalidDelegation))
        );
        assert_eq!(
            client.try_delegate_stake(&delegator, &delegator, &5),
            Err(Ok(Error::InvalidDelegation))
        );
        assert_eq!(
            client.try_delegate_stake(&delegator, &Address::generate(&env), &5),
            Err(Ok(Error::UnknownDelegatee))
        );
        assert_eq!(
            client.try_delegate_stake(&delegator, &agent_owner, &11),
            Err(Ok(Error::StakeNotFound))
        );

        client.delegate_stake(&delegator, &agent_owner, &10);
        assert_eq!(
            client.try_undelegate_stake(&delegator, &agent_owner, &4),
            Err(Ok(Error::StakeNotFound))
        );
        assert_eq!(
            client.try_undelegate_stake(&Address::generate(&env), &agent_owner, &4),
            Err(Ok(Error::DelegationNotFound))
        );
        let _ = agent;
    }

    #[test]
    fn own_stake_unbonding_returns_tokens_after_cooldown() {
        let (env, client, agent_owner, asset, _treasury, _agent) = setup();
        fund(&env, &client, &asset, &agent_owner, 25);
        let tokens = token::Client::new(&env, &asset);

        client.undelegate_stake(&agent_owner, &agent_owner, &25);
        assert_eq!(
            client.try_claim_undelegated(&agent_owner, &agent_owner),
            Err(Ok(Error::UnbondingPeriodActive))
        );
        env.ledger().set_timestamp(DELEGATION_COOLDOWN_SECS);
        assert_eq!(client.claim_undelegated(&agent_owner, &agent_owner), 25);
        assert_eq!(tokens.balance(&agent_owner), 25);
    }

    #[test]
    fn delegator_cannot_exceed_max_delegatees() {
        let (env, client, agent_owner, asset, _treasury, _agent) = setup();
        let registry: Address = env.storage().instance().get(&DataKey::Registry).unwrap();
        let delegator = Address::generate(&env);
        fund(
            &env,
            &client,
            &asset,
            &delegator,
            MAX_DELEGATEES_PER_DELEGATOR as i128 + 1,
        );

        let names = [
            "d0", "d1", "d2", "d3", "d4", "d5", "d6", "d7", "d8", "d9", "d10", "d11", "d12", "d13",
            "d14", "d15", "d16", "d17", "d18",
        ];
        for name in names {
            let owner = Address::generate(&env);
            let agent = Symbol::new(&env, name);
            fund(&env, &client, &asset, &owner, 1);
            bind_second_agent(&env, &client, &registry, &owner, &agent);
            client.delegate_stake(&delegator, &owner, &1);
        }
        assert_eq!(
            client.get_delegatee_count(&delegator),
            MAX_DELEGATEES_PER_DELEGATOR
        );

        let extra_owner = Address::generate(&env);
        let extra_name = Symbol::new(&env, "agx");
        fund(&env, &client, &asset, &extra_owner, 1);
        bind_second_agent(&env, &client, &registry, &extra_owner, &extra_name);
        assert_eq!(
            client.try_delegate_stake(&delegator, &extra_owner, &1),
            Err(Ok(Error::DelegateeLimitReached))
        );

        // Freeing one delegatee slot makes room for a new delegation.
        client.revoke_delegation(&delegator, &agent_owner);
        assert_eq!(
            client.get_delegatee_count(&delegator),
            MAX_DELEGATEES_PER_DELEGATOR - 1
        );
        client.delegate_stake(&delegator, &extra_owner, &1);
        assert_eq!(
            client.get_delegatee_count(&delegator),
            MAX_DELEGATEES_PER_DELEGATOR
        );
    }

    #[test]
    fn delegatee_pool_caps_active_delegators() {
        let (env, client, agent_owner, asset, _treasury, _agent) = setup();
        let mut first = None;
        for _ in 0..MAX_DELEGATORS_PER_DELEGATEE {
            let owner = Address::generate(&env);
            fund(&env, &client, &asset, &owner, 1);
            client.delegate_stake(&owner, &agent_owner, &1);
            first.get_or_insert(owner);
        }
        let extra = Address::generate(&env);
        fund(&env, &client, &asset, &extra, 1);
        assert_eq!(
            client.try_delegate_stake(&extra, &agent_owner, &1),
            Err(Ok(Error::DelegatorLimitReached))
        );

        // A fully claimed slot frees capacity for the extra delegator.
        let first = first.unwrap();
        client.undelegate_stake(&first, &agent_owner, &1);
        env.ledger().set_timestamp(DELEGATION_COOLDOWN_SECS);
        assert_eq!(client.claim_undelegated(&first, &agent_owner), 1);
        client.delegate_stake(&extra, &agent_owner, &1);
        assert_eq!(
            client.get_delegations(&agent_owner).len(),
            MAX_DELEGATORS_PER_DELEGATEE
        );
    }

    #[test]
    fn payer_reward_follows_delegated_pools() {
        let (env, client, agent_owner, asset, _treasury, _agent) = setup();
        fund(&env, &client, &asset, &agent_owner, 60);
        let contributors = [
            Address::generate(&env),
            Address::generate(&env),
            Address::generate(&env),
        ];
        for (owner, amount) in contributors.iter().zip([10, 20, 10]) {
            fund(&env, &client, &asset, owner, amount);
            client.delegate_stake(owner, &agent_owner, &amount);
        }

        let payer = Address::generate(&env);
        token::StellarAssetClient::new(&env, &asset).mint(&payer, &90);
        client.distribute_agent_reward(&payer, &agent_owner, &90);

        let tokens = token::Client::new(&env, &asset);
        assert_eq!(tokens.balance(&agent_owner), 60);
        for (owner, amount) in contributors.iter().zip([9, 18, 9]) {
            assert_eq!(tokens.balance(owner), amount);
        }
    }

    #[test]
    fn slash_drains_delegated_pool_and_pays_treasury() {
        let (env, client, agent_owner, asset, treasury, agent) = setup();
        fund(&env, &client, &asset, &agent_owner, 60);
        let contributor = Address::generate(&env);
        fund(&env, &client, &asset, &contributor, 40);
        client.delegate_stake(&contributor, &agent_owner, &40);
        assert_eq!(client.get_effective_stake(&agent_owner), 100_i128);

        client.slash(&agent_owner, &Bytes::new(&env), &20, &Bytes::new(&env));
        let tokens = token::Client::new(&env, &asset);
        assert_eq!(tokens.balance(&treasury), 20);
        assert_eq!(client.get_effective_stake(&agent_owner), 80_i128);
        let records = client.get_delegations(&agent_owner);
        assert_eq!(records.len(), 1);
        assert_eq!(records.get(0).unwrap().amount, 32);
        assert!(!client.is_blacklisted(&agent_owner));
        let _ = agent;
    }
}

// ─── Reason-based slashing ───────────────────────────────────────────────────

mod slash_reason {
    use super::*;
    use crate::{AddressStakeRecord, DataKey, SlashReason};
    use soroban_sdk::{testutils::Address as _, Address, Bytes, Env};

    fn setup_slash() -> (
        Env,
        CapabilityStakingContractClient<'static>,
        Address,
        Address,
    ) {
        let env = Env::default();
        env.mock_all_auths();

        let contract_id = env.register(CapabilityStakingContract, ());
        let client = CapabilityStakingContractClient::new(&env, &contract_id);

        let admin = Address::generate(&env);
        let treasury = Address::generate(&env);
        let token = Address::generate(&env);
        client.initialize(&admin, &treasury, &token);

        let dr = Address::generate(&env);
        client.set_dispute_resolution(&dr);

        (env, client, contract_id, dr)
    }

    fn seed_address_stake(
        env: &Env,
        contract_id: &Address,
        agent_id: &Address,
        capability: &Bytes,
        amount: i128,
    ) {
        let key = DataKey::AddressStakeRecord(agent_id.clone(), capability.clone());
        let record = AddressStakeRecord {
            agent_id: agent_id.clone(),
            capability: capability.clone(),
            amount_stroops: amount,
            staked_at: env.ledger().sequence(),
        };
        env.as_contract(contract_id, || {
            env.storage().persistent().set(&key, &record);
        });
    }

    #[test]
    #[should_panic(expected = "slash percentage mismatch")]
    fn wrong_percentage_panics() {
        let (env, client, contract_id, _dr) = setup_slash();
        let agent = Address::generate(&env);
        let cap = Bytes::from_slice(&env, b"research");

        seed_address_stake(&env, &contract_id, &agent, &cap, 1_000_000_000);
        client.slash_by_reason(&agent, &cap, &SlashReason::TaskFailure, &10_u32);
    }

    #[test]
    fn task_failure_takes_five_percent() {
        let (env, client, contract_id, _dr) = setup_slash();
        let agent = Address::generate(&env);
        let cap = Bytes::from_slice(&env, b"research");
        let initial: i128 = 1_000_000_000;

        seed_address_stake(&env, &contract_id, &agent, &cap, initial);
        client.slash_by_reason(&agent, &cap, &SlashReason::TaskFailure, &5_u32);

        let history = client.get_slash_history(&agent);
        assert_eq!(history.len(), 1);
        let entry = history.get(0).unwrap();
        assert_eq!(entry.amount_slashed, initial * 5 / 100);
        assert_eq!(entry.remaining_stake, initial - initial * 5 / 100);
        assert_eq!(entry.reason, SlashReason::TaskFailure);
    }

    #[test]
    fn sla_breach_takes_twenty_five_percent() {
        let (env, client, contract_id, _dr) = setup_slash();
        let agent = Address::generate(&env);
        let cap = Bytes::from_slice(&env, b"coding");
        let initial: i128 = 1_000_000_000;

        seed_address_stake(&env, &contract_id, &agent, &cap, initial);
        client.slash_by_reason(&agent, &cap, &SlashReason::SLABreach, &25_u32);

        let entry = client.get_slash_history(&agent).get(0).unwrap();
        assert_eq!(entry.amount_slashed, initial * 25 / 100);
        assert_eq!(entry.reason, SlashReason::SLABreach);
    }

    #[test]
    fn fraud_takes_everything_and_blacklists() {
        let (env, client, contract_id, _dr) = setup_slash();
        let agent = Address::generate(&env);
        let cap = Bytes::from_slice(&env, b"risk");
        let initial: i128 = 500_000_000;

        seed_address_stake(&env, &contract_id, &agent, &cap, initial);
        client.slash_by_reason(&agent, &cap, &SlashReason::FraudProven, &100_u32);

        let entry = client.get_slash_history(&agent).get(0).unwrap();
        assert_eq!(entry.amount_slashed, initial);
        assert_eq!(entry.remaining_stake, 0);
        assert!(client.is_blacklisted(&agent));
    }

    #[test]
    fn history_is_empty_for_new_agent_and_accumulates() {
        let (env, client, contract_id, _dr) = setup_slash();
        let agent = Address::generate(&env);
        assert_eq!(client.get_slash_history(&agent).len(), 0);

        let cap1 = Bytes::from_slice(&env, b"research");
        let cap2 = Bytes::from_slice(&env, b"coding");
        seed_address_stake(&env, &contract_id, &agent, &cap1, 1_000_000_000);
        seed_address_stake(&env, &contract_id, &agent, &cap2, 2_000_000_000);

        client.slash_by_reason(&agent, &cap1, &SlashReason::TaskFailure, &5_u32);
        client.slash_by_reason(&agent, &cap2, &SlashReason::SLABreach, &25_u32);

        let history = client.get_slash_history(&agent);
        assert_eq!(history.len(), 2);
        assert_eq!(history.get(0).unwrap().reason, SlashReason::TaskFailure);
        assert_eq!(history.get(1).unwrap().reason, SlashReason::SLABreach);
    }
}

// ─── Platform-funded rewards ─────────────────────────────────────────────────

mod rewards {
    use super::*;
    use soroban_sdk::{
        contract, contractimpl, symbol_short,
        testutils::{Address as _, Events as _},
        token, Address, Env, Map, Symbol,
    };

    #[contract]
    struct RewardSource;

    #[contractimpl]
    impl RewardSource {
        pub fn get_admin(env: Env) -> Option<Address> {
            env.storage().instance().get(&symbol_short!("admin"))
        }

        pub fn get_agent_owner(env: Env, agent_id: Symbol) -> Option<Address> {
            let entry: Option<(Address, u32)> = env.storage().instance().get(&agent_id);
            entry.map(|(wallet, _)| wallet)
        }

        pub fn get_uptime_factor(env: Env, agent_id: Symbol) -> u32 {
            let entry: (Address, u32) = env.storage().instance().get(&agent_id).unwrap();
            entry.1
        }
    }

    #[test]
    fn distributes_pool_across_eligible_bonds_and_claims_once() {
        let env = Env::default();
        env.cost_estimate().budget().reset_unlimited();
        env.mock_all_auths();
        let admin = Address::generate(&env);
        let treasury = Address::generate(&env);
        let token_id = env
            .register_stellar_asset_contract_v2(admin.clone())
            .address();
        let mint = token::StellarAssetClient::new(&env, &token_id);
        let tokens = token::Client::new(&env, &token_id);
        let staking_id = env.register(CapabilityStakingContract, ());
        let staking = CapabilityStakingContractClient::new(&env, &staking_id);
        let source = env.register(RewardSource, ());
        env.as_contract(&source, || {
            env.storage()
                .instance()
                .set(&symbol_short!("admin"), &admin)
        });
        staking.initialize(&admin, &treasury, &token_id);
        staking.configure_rewards(&source, &source);
        assert_eq!(
            staking.try_configure_rewards(&source, &source),
            Err(Ok(crate::Error::AlreadyInitialized))
        );

        let capability = symbol_short!("compute");
        staking.set_min_stake(&capability, &1);
        let mut expected = Map::<Address, i128>::new(&env);
        for (name, amount, factor, share) in [
            ("a", 500_i128, 10_000_u32, 526_i128),
            ("b", 200, 5_000, 105),
            ("c", 150, 9_500, 150),
            ("d", 100, 10_000, 105),
            ("e", 50, 0, 0),
        ] {
            let agent = Symbol::new(&env, name);
            let owner = Address::generate(&env);
            mint.mint(&owner, &amount);
            env.as_contract(&source, || {
                env.storage()
                    .instance()
                    .set(&agent, &(owner.clone(), factor))
            });
            staking.stake_bond(&owner, &agent, &capability, &amount);
            expected.set(owner, share);
        }

        mint.mint(&admin, &1_000);
        env.set_auths(&[]);
        assert!(staking.try_distribute_rewards(&1_000).is_err());
        env.mock_all_auths();
        staking.distribute_rewards(&1_000);

        assert!(env
            .events()
            .all()
            .iter()
            .any(|(contract, _, _)| { contract == staking_id }));
        for (owner, share) in expected.iter() {
            assert_eq!(staking.get_claimable_rewards(&owner), share);
            assert_eq!(staking.claim_rewards(&owner), share);
            assert_eq!(tokens.balance(&owner), share);
            assert_eq!(staking.claim_rewards(&owner), 0);
        }
        // The unattributed remainder stays custodied for the next round.
        assert_eq!(tokens.balance(&staking_id), 114);
    }

    #[test]
    fn reward_distribution_requires_configured_sources() {
        let env = Env::default();
        env.mock_all_auths();
        env.cost_estimate().budget().reset_unlimited();
        let admin = Address::generate(&env);
        let treasury = Address::generate(&env);
        let token_id = env
            .register_stellar_asset_contract_v2(admin.clone())
            .address();
        let staking_id = env.register(CapabilityStakingContract, ());
        let staking = CapabilityStakingContractClient::new(&env, &staking_id);
        staking.initialize(&admin, &treasury, &token_id);

        assert_eq!(
            staking.try_distribute_rewards(&10),
            Err(Ok(crate::Error::RewardSourcesMissing))
        );
        assert_eq!(
            staking.try_distribute_rewards(&0),
            Err(Ok(crate::Error::RewardSourcesMissing))
        );
        let _ = staking_id;
    }

    #[test]
    fn agent_reward_requires_stake_and_positive_amount() {
        let env = Env::default();
        env.mock_all_auths();
        env.cost_estimate().budget().reset_unlimited();
        let admin = Address::generate(&env);
        let treasury = Address::generate(&env);
        let token_id = env
            .register_stellar_asset_contract_v2(admin.clone())
            .address();
        let staking_id = env.register(CapabilityStakingContract, ());
        let staking = CapabilityStakingContractClient::new(&env, &staking_id);
        staking.initialize(&admin, &treasury, &token_id);

        let payer = Address::generate(&env);
        let agent = Address::generate(&env);
        assert_eq!(
            staking.try_distribute_agent_reward(&payer, &agent, &0),
            Err(Ok(crate::Error::InvalidDelegation))
        );
        assert_eq!(
            staking.try_distribute_agent_reward(&payer, &agent, &10),
            Err(Ok(crate::Error::StakeNotFound))
        );
        let _ = staking_id;
    }
}
