#![cfg(test)]

use crate::{VeriRiskOracle, VeriRiskOracleClient};
use soroban_sdk::{testutils::{Address as _, Ledger as _}, Address, Bytes, Env, String};

#[test]
fn test_submit_and_retrieve_risk() {
    let env = Env::default();
    env.mock_all_auths();
    let contract_id = env.register_contract(None, VeriRiskOracle);
    let client = VeriRiskOracleClient::new(&env, &contract_id);

    let admin = Address::generate(&env);
    let signer = Address::generate(&env);
    client.initialize(&admin, &signer);

    let protocol_id = Bytes::from_slice(&env, &[0u8; 32]);
    let ts = 1_700_000_000u64;
    env.ledger().set_timestamp(ts - 60);

    client.submit_risk(
        &signer,
        &protocol_id,
        &7500u32,
        &String::from_str(&env, "xgb-v2.4.1"),
        &ts,
    );

    let record = client.get_latest_risk(&protocol_id).unwrap();
    assert_eq!(record.risk_score, 7500);
}

#[test]
fn test_replay_protection() {
    let env = Env::default();
    env.mock_all_auths();
    let contract_id = env.register_contract(None, VeriRiskOracle);
    let client = VeriRiskOracleClient::new(&env, &contract_id);

    let admin = Address::generate(&env);
    let signer = Address::generate(&env);
    client.initialize(&admin, &signer);

    let protocol_id = Bytes::from_slice(&env, &[1u8; 32]);
    let ts = 1_700_000_100u64;
    env.ledger().set_timestamp(ts - 10);
    client.submit_risk(&signer, &protocol_id, &5000u32, &String::from_str(&env, "xgb-v2"), &ts);

    let second = client.try_submit_risk(&signer, &protocol_id, &6000u32, &String::from_str(&env, "xgb-v2"), &ts);
    assert!(second.is_err());
}

#[test]
fn test_pause_unpause() {
    let env = Env::default();
    env.mock_all_auths();
    let contract_id = env.register_contract(None, VeriRiskOracle);
    let client = VeriRiskOracleClient::new(&env, &contract_id);

    let admin = Address::generate(&env);
    let signer = Address::generate(&env);
    client.initialize(&admin, &signer);

    let protocol_id = Bytes::from_slice(&env, &[2u8; 32]);
    client.pause_protocol(&admin, &protocol_id);
    assert!(client.is_paused(&protocol_id));
    client.unpause_protocol(&admin, &protocol_id);
    assert!(!client.is_paused(&protocol_id));
}
