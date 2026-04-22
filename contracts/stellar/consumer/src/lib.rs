#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, symbol_short, Address, Bytes, Env,
};

#[contracttype]
pub enum ConsumerKey {
    Admin,
    OracleContract,
    RiskThreshold,
    Initialized,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum ConsumerError {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    Unauthorized = 3,
    RiskTooHigh = 4,
    ProtocolPaused = 5,
}

#[contract]
pub struct VeriRiskConsumer;

#[contractimpl]
impl VeriRiskConsumer {
    pub fn initialize(env: Env, admin: Address, oracle_contract: Address, risk_threshold: u32) -> Result<(), ConsumerError> {
        if env.storage().instance().has(&ConsumerKey::Initialized) {
            return Err(ConsumerError::AlreadyInitialized);
        }
        admin.require_auth();
        env.storage().instance().set(&ConsumerKey::Admin, &admin);
        env.storage().instance().set(&ConsumerKey::OracleContract, &oracle_contract);
        env.storage().instance().set(&ConsumerKey::RiskThreshold, &risk_threshold);
        env.storage().instance().set(&ConsumerKey::Initialized, &true);
        Ok(())
    }

    pub fn update_threshold(env: Env, admin: Address, risk_threshold: u32) -> Result<(), ConsumerError> {
        admin.require_auth();
        let stored_admin: Address = env
            .storage()
            .instance()
            .get(&ConsumerKey::Admin)
            .ok_or(ConsumerError::NotInitialized)?;
        if admin != stored_admin {
            return Err(ConsumerError::Unauthorized);
        }
        env.storage().instance().set(&ConsumerKey::RiskThreshold, &risk_threshold);
        Ok(())
    }

    pub fn deposit(env: Env, user: Address, protocol_id: Bytes, amount: i128) -> Result<(), ConsumerError> {
        user.require_auth();

        let initialized: bool = env
            .storage()
            .instance()
            .get(&ConsumerKey::Initialized)
            .unwrap_or(false);
        if !initialized {
            return Err(ConsumerError::NotInitialized);
        }

        let oracle: Address = env
            .storage()
            .instance()
            .get(&ConsumerKey::OracleContract)
            .ok_or(ConsumerError::NotInitialized)?;

        let paused: bool = env.invoke_contract(
            &oracle,
            &symbol_short!("is_paused"),
            soroban_sdk::vec![&env, protocol_id.clone().into()],
        );
        if paused {
            return Err(ConsumerError::ProtocolPaused);
        }

        env.events().publish((symbol_short!("Deposit"), protocol_id), (user, amount));
        Ok(())
    }
}

#[cfg(test)]
mod test;
