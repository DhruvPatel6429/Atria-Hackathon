#![no_std]
use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short, Address, BytesN, Env, Symbol,
};

/// Storage Keys
#[derive(Clone)]
#[contracttype]
pub enum DataKey {
    AuthorizedSigner,
    Risk(BytesN<32>),                // poolId => RiskData
    Nonce(Address, BytesN<32>),      // signer + poolId => nonce
}

/// Risk Data Struct
#[derive(Clone)]
#[contracttype]
pub struct RiskData {
    pub score: u32,
    pub timestamp: u64,
    pub cid_hash: BytesN<32>,
    pub nonce: u64,
}

#[contract]
pub struct VeriRiskOracle;

#[contractimpl]
impl VeriRiskOracle {

    /// Constructor (initialize signer)
    pub fn initialize(env: Env, signer: Address) {
        if env.storage().instance().has(&DataKey::AuthorizedSigner) {
            panic!("Already initialized");
        }
        if signer == Address::from_string(&env, &"".into()) {
            panic!("Invalid signer");
        }

        env.storage().instance().set(&DataKey::AuthorizedSigner, &signer);
    }

    /// Get authorized signer
    pub fn get_signer(env: Env) -> Address {
        env.storage()
            .instance()
            .get(&DataKey::AuthorizedSigner)
            .unwrap()
    }

    /// Submit risk (signature verification handled off-chain)
    pub fn submit_risk(
        env: Env,
        pool_id: BytesN<32>,
        score: u32,
        timestamp: u64,
        cid_hash: BytesN<32>,
        nonce: u64,
        caller: Address, // signer
    ) {
        // Require signer auth
        caller.require_auth();

        let authorized: Address = env
            .storage()
            .instance()
            .get(&DataKey::AuthorizedSigner)
            .unwrap();

        if caller != authorized {
            panic!("Unauthorized signer");
        }

        if score > 100 {
            panic!("Invalid score");
        }

        let now = env.ledger().timestamp();

        if timestamp > now + 300 {
            panic!("Timestamp too far in future");
        }

        if timestamp < now - 3600 {
            panic!("Timestamp too old");
        }

        // Nonce check
        let nonce_key = DataKey::Nonce(caller.clone(), pool_id.clone());
        let last_nonce: u64 = env.storage().instance().get(&nonce_key).unwrap_or(0);

        if nonce <= last_nonce {
            panic!("Nonce already used");
        }

        env.storage().instance().set(&nonce_key, &nonce);

        // Store risk
        let data = RiskData {
            score,
            timestamp,
            cid_hash,
            nonce,
        };

        env.storage()
            .instance()
            .set(&DataKey::Risk(pool_id.clone()), &data);

        // Emit event
        env.events().publish(
            (symbol_short!("risk"), pool_id),
            (score, timestamp),
        );
    }

    /// Get latest risk
    pub fn get_latest_risk(
        env: Env,
        pool_id: BytesN<32>,
    ) -> RiskData {
        env.storage()
            .instance()
            .get(&DataKey::Risk(pool_id))
            .unwrap()
    }

    /// Update signer (admin only)
    pub fn update_signer(env: Env, new_signer: Address, admin: Address) {
        admin.require_auth();

        let current_admin = env.current_contract_address();
        if admin != current_admin {
            panic!("Only admin can update");
        }

        env.storage()
            .instance()
            .set(&DataKey::AuthorizedSigner, &new_signer);
    }

    /// Check staleness
    pub fn is_risk_stale(
        env: Env,
        pool_id: BytesN<32>,
        max_age: u64,
    ) -> bool {
        let data: Option<RiskData> =
            env.storage().instance().get(&DataKey::Risk(pool_id.clone()));

        if data.is_none() {
            return true;
        }

        let timestamp = data.unwrap().timestamp;
        let now = env.ledger().timestamp();

        now - timestamp > max_age
    }
}