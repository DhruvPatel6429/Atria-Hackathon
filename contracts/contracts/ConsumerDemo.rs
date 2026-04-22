#![no_std]
use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short, Address, BytesN, Env, String,
};

use crate::veririsk_oracle::VeriRiskOracleClient;

/// Storage keys
#[derive(Clone)]
#[contracttype]
pub enum DataKey {
    Oracle,
    Paused(BytesN<32>),
    Collateral(BytesN<32>),
    PauseThreshold,
    CollateralThreshold,
}

/// Contract
#[contract]
pub struct ConsumerDemo;

#[contractimpl]
impl ConsumerDemo {

    /// Initialize contract
    pub fn initialize(env: Env, oracle: Address) {
        env.storage().instance().set(&DataKey::Oracle, &oracle);
        env.storage().instance().set(&DataKey::PauseThreshold, &75u32);
        env.storage().instance().set(&DataKey::CollateralThreshold, &60u32);
    }

    /// Get oracle client
    fn get_oracle(env: &Env) -> VeriRiskOracleClient {
        let oracle: Address = env.storage().instance().get(&DataKey::Oracle).unwrap();
        VeriRiskOracleClient::new(env, &oracle)
    }

    /// Check risk and act
    pub fn check_and_act(env: Env, pool_id: BytesN<32>) {
        let oracle = Self::get_oracle(&env);

        let risk = oracle.get_latest_risk(&pool_id);
        let score = risk.score;
        let timestamp = risk.timestamp;

        if timestamp == 0 {
            panic!("No risk data");
        }

        let stale = oracle.is_risk_stale(&pool_id, &3600u64);
        if stale {
            panic!("Risk data stale");
        }

        let pause_threshold: u32 = env.storage().instance().get(&DataKey::PauseThreshold).unwrap();
        let collateral_threshold: u32 = env.storage().instance().get(&DataKey::CollateralThreshold).unwrap();

        let paused: bool = env.storage().instance().get(&DataKey::Paused(pool_id.clone())).unwrap_or(false);

        if score >= pause_threshold && !paused {
            Self::pause_pool_internal(&env, pool_id.clone(), score);
        } else if score < pause_threshold && paused {
            Self::unpause_pool_internal(&env, pool_id.clone());
        }

        if score >= collateral_threshold {
            Self::adjust_collateral(&env, pool_id.clone(), score);
        }
    }

    /// Simulate action
    pub fn simulate_action(env: Env, pool_id: BytesN<32>) -> (String, u32) {
        let oracle = Self::get_oracle(&env);

        let risk = oracle.get_latest_risk(&pool_id);
        let score = risk.score;
        let timestamp = risk.timestamp;

        if timestamp == 0 {
            return (String::from_str(&env, "NO_DATA"), 0);
        }

        if oracle.is_risk_stale(&pool_id, &3600u64) {
            return (String::from_str(&env, "STALE_DATA"), score);
        }

        let pause_threshold: u32 = env.storage().instance().get(&DataKey::PauseThreshold).unwrap();
        let collateral_threshold: u32 = env.storage().instance().get(&DataKey::CollateralThreshold).unwrap();

        let paused: bool = env.storage().instance().get(&DataKey::Paused(pool_id.clone())).unwrap_or(false);

        if score >= pause_threshold && !paused {
            return (String::from_str(&env, "PAUSE_POOL"), score);
        } else if score < pause_threshold && paused {
            return (String::from_str(&env, "UNPAUSE_POOL"), score);
        } else if score >= collateral_threshold {
            return (String::from_str(&env, "INCREASE_COLLATERAL"), score);
        } else {
            return (String::from_str(&env, "NO_ACTION_NEEDED"), score);
        }
    }

    /// Internal pause
    fn pause_pool_internal(env: &Env, pool_id: BytesN<32>, score: u32) {
        env.storage().instance().set(&DataKey::Paused(pool_id.clone()), &true);

        env.events().publish(
            (symbol_short!("paused"), pool_id),
            score,
        );
    }

    /// Internal unpause
    fn unpause_pool_internal(env: &Env, pool_id: BytesN<32>) {
        env.storage().instance().set(&DataKey::Paused(pool_id.clone()), &false);

        env.events().publish(
            (symbol_short!("unpaused"), pool_id),
            (),
        );
    }

    /// Adjust collateral
    fn adjust_collateral(env: &Env, pool_id: BytesN<32>, score: u32) {
        let old_factor: u32 = env.storage().instance().get(&DataKey::Collateral(pool_id.clone())).unwrap_or(100);

        let mut new_factor = 100 + (score - 50);
        if new_factor > 200 {
            new_factor = 200;
        }

        if new_factor != old_factor {
            env.storage().instance().set(&DataKey::Collateral(pool_id.clone()), &new_factor);

            env.events().publish(
                (symbol_short!("collateral"), pool_id),
                (old_factor, new_factor),
            );
        }
    }

    /// Manual pause
    pub fn pause_pool(env: Env, pool_id: BytesN<32>, caller: Address) {
        caller.require_auth();

        let oracle = Self::get_oracle(&env);
        let risk = oracle.get_latest_risk(&pool_id);

        if risk.timestamp == 0 {
            panic!("No data");
        }

        if oracle.is_risk_stale(&pool_id, &3600u64) {
            panic!("Stale");
        }

        let threshold: u32 = env.storage().instance().get(&DataKey::PauseThreshold).unwrap();
        if risk.score < threshold {
            panic!("Risk too low");
        }

        let paused: bool = env.storage().instance().get(&DataKey::Paused(pool_id.clone())).unwrap_or(false);
        if paused {
            panic!("Already paused");
        }

        Self::pause_pool_internal(&env, pool_id, risk.score);
    }

    /// Manual unpause
    pub fn unpause_pool(env: Env, pool_id: BytesN<32>, caller: Address) {
        caller.require_auth();

        let paused: bool = env.storage().instance().get(&DataKey::Paused(pool_id.clone())).unwrap_or(false);
        if !paused {
            panic!("Not paused");
        }

        Self::unpause_pool_internal(&env, pool_id);
    }

    /// Check paused
    pub fn is_pool_paused(env: Env, pool_id: BytesN<32>) -> bool {
        env.storage().instance().get(&DataKey::Paused(pool_id)).unwrap_or(false)
    }

    /// Update thresholds
    pub fn update_thresholds(env: Env, pause: u32, collateral: u32, admin: Address) {
        admin.require_auth();

        env.storage().instance().set(&DataKey::PauseThreshold, &pause);
        env.storage().instance().set(&DataKey::CollateralThreshold, &collateral);
    }
}