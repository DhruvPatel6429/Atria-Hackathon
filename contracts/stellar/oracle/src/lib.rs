#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, log, symbol_short, Address, Bytes, Env, String,
    Symbol,
};

#[contracttype]
#[derive(Clone, Debug)]
pub struct RiskRecord {
    pub protocol_id: Bytes,
    pub risk_score: u32,
    pub risk_label: Symbol,
    pub model_version: String,
    pub timestamp: u64,
    pub submitted_by: Address,
}

#[contracttype]
pub enum DataKey {
    OracleSigner,
    LatestRisk(Bytes),
    LastTimestamp(Bytes),
    Paused(Bytes),
    Admin,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum OracleError {
    Unauthorized = 1,
    ReplayDetected = 2,
    StaleData = 3,
    InvalidScore = 4,
    ProtocolPaused = 5,
    NotPaused = 6,
    AlreadyInitialized = 7,
}

const MAX_STALENESS_SECONDS: u64 = 600;

#[contract]
pub struct VeriRiskOracle;

#[contractimpl]
impl VeriRiskOracle {
    pub fn initialize(env: Env, admin: Address, oracle_signer: Address) -> Result<(), OracleError> {
        if env.storage().instance().has(&DataKey::Admin) {
            return Err(OracleError::AlreadyInitialized);
        }
        admin.require_auth();
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::OracleSigner, &oracle_signer);
        Ok(())
    }

    pub fn submit_risk(
        env: Env,
        oracle_signer: Address,
        protocol_id: Bytes,
        risk_score: u32,
        model_version: String,
        timestamp: u64,
    ) -> Result<(), OracleError> {
        oracle_signer.require_auth();
        let stored_signer: Address = env
            .storage()
            .instance()
            .get(&DataKey::OracleSigner)
            .ok_or(OracleError::Unauthorized)?;
        if oracle_signer != stored_signer {
            return Err(OracleError::Unauthorized);
        }

        if risk_score > 10000 {
            return Err(OracleError::InvalidScore);
        }

        let last_ts: u64 = env
            .storage()
            .persistent()
            .get(&DataKey::LastTimestamp(protocol_id.clone()))
            .unwrap_or(0);
        if timestamp <= last_ts {
            return Err(OracleError::ReplayDetected);
        }

        let now = env.ledger().timestamp();
        if now > timestamp + MAX_STALENESS_SECONDS {
            return Err(OracleError::StaleData);
        }

        let risk_label = if risk_score >= 8500 {
            symbol_short!("CRITICAL")
        } else if risk_score >= 7000 {
            symbol_short!("HIGH")
        } else if risk_score >= 4000 {
            symbol_short!("MEDIUM")
        } else {
            symbol_short!("LOW")
        };

        let record = RiskRecord {
            protocol_id: protocol_id.clone(),
            risk_score,
            risk_label,
            model_version,
            timestamp,
            submitted_by: oracle_signer,
        };
        env.storage().persistent().set(&DataKey::LatestRisk(protocol_id.clone()), &record);
        env.storage().persistent().set(&DataKey::LastTimestamp(protocol_id.clone()), &timestamp);

        env.events().publish((symbol_short!("RiskUpd"), protocol_id), (risk_score, timestamp));
        log!(&env, "VeriRisk: risk submitted, score={}, ts={}", risk_score, timestamp);
        Ok(())
    }

    pub fn get_latest_risk(env: Env, protocol_id: Bytes) -> Option<RiskRecord> {
        env.storage().persistent().get(&DataKey::LatestRisk(protocol_id))
    }

    pub fn pause_protocol(env: Env, caller: Address, protocol_id: Bytes) -> Result<(), OracleError> {
        caller.require_auth();
        let admin: Address = env
            .storage()
            .instance()
            .get(&DataKey::Admin)
            .ok_or(OracleError::Unauthorized)?;
        if caller != admin {
            return Err(OracleError::Unauthorized);
        }
        env.storage().persistent().set(&DataKey::Paused(protocol_id.clone()), &true);
        env.events().publish((symbol_short!("Paused"), protocol_id), ());
        Ok(())
    }

    pub fn unpause_protocol(env: Env, caller: Address, protocol_id: Bytes) -> Result<(), OracleError> {
        caller.require_auth();
        let admin: Address = env
            .storage()
            .instance()
            .get(&DataKey::Admin)
            .ok_or(OracleError::Unauthorized)?;
        if caller != admin {
            return Err(OracleError::Unauthorized);
        }
        let is_paused: bool = env
            .storage()
            .persistent()
            .get(&DataKey::Paused(protocol_id.clone()))
            .unwrap_or(false);
        if !is_paused {
            return Err(OracleError::NotPaused);
        }
        env.storage().persistent().set(&DataKey::Paused(protocol_id.clone()), &false);
        env.events().publish((symbol_short!("Unpaused"), protocol_id), ());
        Ok(())
    }

    pub fn is_paused(env: Env, protocol_id: Bytes) -> bool {
        env.storage().persistent().get(&DataKey::Paused(protocol_id)).unwrap_or(false)
    }

    pub fn rotate_signer(env: Env, admin: Address, new_signer: Address) -> Result<(), OracleError> {
        admin.require_auth();
        let stored_admin: Address = env
            .storage()
            .instance()
            .get(&DataKey::Admin)
            .ok_or(OracleError::Unauthorized)?;
        if admin != stored_admin {
            return Err(OracleError::Unauthorized);
        }
        env.storage().instance().set(&DataKey::OracleSigner, &new_signer);
        Ok(())
    }
}

#[cfg(test)]
mod test;
