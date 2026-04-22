#![cfg(test)]

use super::*;
use soroban_sdk::{testutils::Address as _, Address, Bytes, Env};

#[test]
fn test_initialize_once() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, VeriRiskConsumer);
    let client = VeriRiskConsumerClient::new(&env, &contract_id);

    let admin = Address::generate(&env);
    let oracle = Address::generate(&env);

    client.initialize(&admin, &oracle, &7000u32);
    assert!(client.try_initialize(&admin, &oracle, &7000u32).is_err());
}

#[test]
fn test_deposit_rejects_when_not_initialized() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, VeriRiskConsumer);
    let client = VeriRiskConsumerClient::new(&env, &contract_id);

    let user = Address::generate(&env);
    let pool = Bytes::from_slice(&env, &[1u8; 32]);

    assert!(client.try_deposit(&user, &pool, &100i128).is_err());
}
