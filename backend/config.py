from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Stellar chain
    STELLAR_SIGNER_SECRET_KEY: str = ""
    STELLAR_ORACLE_CONTRACT_ID: str = ""
    STELLAR_CONSUMER_CONTRACT_ID: str = ""
    STELLAR_NETWORK: str = "testnet"
    STELLAR_RPC_URL: str = "https://soroban-testnet.stellar.org"
    STELLAR_HORIZON_URL: str = "https://horizon-testnet.stellar.org"
    STELLAR_EXPLORER_BASE: str = "https://stellar.expert/explorer/testnet/tx"

    # APIs
    COINGECKO_API_KEY: str = ""
    THEGRAPH_API_KEY: str = ""

    # Database
    DATABASE_URL: str = "sqlite:///./veririsk.db"
    REDIS_URL: str = "redis://localhost:6379/0"

    # IPFS
    IPFS_GATEWAY: str = "https://ipfs.io/ipfs/"
    IPFS_API: str = "/ip4/127.0.0.1/tcp/5001"

    # Model
    MODEL_PATH: str = "../models/xgb_veririsk_v1.pkl"
    MODEL_VERSION: str = "xgb-v2.4.1"
    RISK_CRITICAL_THRESHOLD: float = 0.85

    # API/app
    JWT_SECRET: str = "dev-only-change-me"
    API_RATE_LIMIT: int = 100
    UPDATE_INTERVAL_SECONDS: int = 300


settings = Settings()

# Backward-compatible alias for existing imports.
config = settings
