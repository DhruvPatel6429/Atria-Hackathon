# VeriRisk: Verifiable AI Risk Oracle for DeFi

**A comprehensive full-stack DeFi risk operations platform combining predictive machine learning, explainability, autonomous defense workflows, and blockchain verifiability on Stellar Soroban.**

VeriRisk is an enterprise-grade system that enables DeFi protocol operators to monitor, predict, and respond to protocol risks in real-time. It integrates live protocol data ingestion, advanced ML-based risk prediction, AI-powered autonomous monitoring, on-chain verification, and crisis simulation—all presented through an intuitive web operations console.

## 🎯 Core Value Proposition

- **Real-Time Risk Intelligence**: Continuously monitor 18+ protocols with live data feeds
- **Predictive Risk Scoring**: XGBoost-based ML models with SHAP explainability for each prediction
- **Autonomous Defense**: AI-powered Risk Guardian agent that investigates anomalies and triggers emergency actions
- **Verifiable On-Chain Proofs**: Cryptographically signed risk predictions submitted to Stellar Soroban contracts
- **Crisis Simulation**: What-if scenario analysis and cross-protocol contagion modeling
- **Operations Console**: Real-time dashboard with alerts, heatmaps, threat intelligence, and performance analytics

## 📦 What's Included

This full-featured platform includes:
- **Live & Synthetic Data Pipelines**: Multi-protocol snapshot ingestion with real DeFiLlama sources and intelligent fallback generation
- **ML Risk Scoring System**: Predictive models with 10+ time-series features and automatic retraining
- **Risk History & Alerting**: Persistent historical tracking with severity-based alert generation
- **SHAP-Based Explainability**: Feature-level attribution for every prediction and alert
- **Autonomous AI Agent**: Gemini-powered Risk Guardian with tool-driven investigation workflows
- **Smart Contract Integration**: Soroban oracle and consumer contracts with replay protection and pause controls
- **Crisis Labs**: Simulation engine for TVL/volume/volatility shocks and cross-protocol contagion analysis
- **Threat Intelligence**: Wallet watchdog, suspicious activity detection, and operational triage
- **Operations Frontend**: Multi-page Next.js dashboard with real-time streaming, charting, and control interfaces
- **Complete REST API**: 50+ endpoints for all operational workflows
- **End-to-End Security**: Signed transactions, nonce-based replay protection, and emergency workflows

---

## 🚀 Key Features by Domain

### 1. Data Ingestion and Real-Time Pipeline

### 1. Data Ingestion and Real-Time Pipeline

**Multi-protocol snapshot ingestion with live data and intelligent fallback generation.**

- **Real-Time Data Fetching** from DeFiLlama API with automatic retry logic and exponential backoff
- **18 Monitored Protocols**: Uniswap V2/V3, Aave V3, Compound V2, Curve, MakerDAO, Lido, dYdX, Yearn, Balancer, Acala, Lending Pool, Lending Pool V3, Kyber, Paraswap, 1inch, 0x, and more
- **Hourly Snapshot Jobs** for historical time-series foundation
- **Synthetic Data Fallback** when live APIs are unavailable—ensures continuous operation
- **Data Validation Pipeline** with comprehensive logging for debugging
- **Auto-Scheduled Fetching** runs every 5-10 minutes automatically on startup

Key Modules:
- [backend/data_fetcher.py](backend/data_fetcher.py) - Core fetching logic
- [backend/fetch_real_protocols.py](backend/fetch_real_protocols.py) - DeFiLlama integration
- [backend/protocols.py](backend/protocols.py) - Protocol definitions and metadata
- [backend/jobs/hourly_snapshot.py](backend/jobs/hourly_snapshot.py) - Historical snapshot job
- [backend/REALTIME_DATA_GUIDE.md](backend/REALTIME_DATA_GUIDE.md) - Implementation details

### 2. Advanced Feature Engineering & Time-Series Analysis

**Compute 10+ predictive and time-series signals from protocol snapshots.**

- **Basic Time-Series Features**: TVL trends, volume momentum, volatility calculations
- **Advanced Features**: Anomaly detection, moving averages, rate-of-change, reserve ratios, fee impacts
- **Feature Registry**: Centralized metadata for all 10+ features with documentation
- **Automated Feature Computation** as part of the risk prediction pipeline
- **Historical Trend Analysis** supporting risk trajectory forecasting

Key Modules:
- [backend/features/basic_timeseries.py](backend/features/basic_timeseries.py)
- [backend/features/advanced_features.py](backend/features/advanced_features.py)

### 3. Predictive Risk Intelligence & ML Model

**XGBoost-based risk scoring with multi-level classification and confidence estimation.**

- **Pre-trained XGBoost Model** (v1 & v2 metadata included)
- **Risk Level Classification**: LOW, MEDIUM, HIGH with numeric scores (0-100 scale)
- **Pool-Level Predictions**: Individual protocol risk assessment
- **Batch Prediction Pipeline**: Score all protocols in one operation
- **Time-to-Failure Scoring**: Early-warning signals for rapid deterioration
- **Continuous Learning**: Automatic model retraining endpoint
- **Ensemble Support**: Can integrate multiple models for cross-validation

Key Modules:
- [backend/model_trainer.py](backend/model_trainer.py) - Model training and retraining
- [backend/model_server.py](backend/model_server.py) - Inference engine and model serving
- [backend/services/risk_evaluator.py](backend/services/risk_evaluator.py) - Risk evaluation pipeline
- [backend/routers/model_info.py](backend/routers/model_info.py) - Model transparency endpoints

### 4. SHAP-Based Explainability & Model Transparency

**Human-readable explanations for every prediction and decision.**

- **SHAP Explainer Integration**: Top-3 feature attribution for each risk prediction
- **Feature Importance Registry**: Centralized metadata explaining what each feature means
- **Model Architecture Transparency**: Full visibility into model structure and hyperparameters
- **Prediction Audit Trail**: Every decision is logged with its explanation
- **Explainability Dashboard**: Frontend components visualizing feature contributions
- **Stakeholder-Friendly Reports**: Easy-to-understand explanations for non-technical audiences

Key Modules:
- [backend/services/explainability_service.py](backend/services/explainability_service.py)
- [backend/routers/model_info.py](backend/routers/model_info.py)
- [frontend/components/ModelTransparencyPanel.tsx](frontend/components/ModelTransparencyPanel.tsx)

### 5. Risk History Tracking & Alert Generation

**Persistent tracking of all risk assessments with automated alert generation.**

- **Risk History Persistence**: Every prediction is stored with timestamp and metadata
- **Automated Alert Engine**: Generates alerts when risk scores cross severity thresholds
- **Alert Types**:
  - **HIGH_RISK_ALERT**: Risk score exceeds HIGH threshold (typically 70+)
  - **EARLY_WARNING_ALERT**: Risk trajectory shows rapid escalation
  - **RISK_ESCALATION**: Risk level increased from previous cycle
- **Alert Management**: Retrieve, filter by severity and status (pending, confirmed, resolved)
- **Risk Trend Analysis**: Track risk evolution over time for pattern recognition
- **Portfolio Summary**: Aggregate risk statistics and TVL distribution
- **Risk Heatmap**: Real-time visualization of protocol risk across the ecosystem

Key Modules:
- [backend/db_models/risk_history.py](backend/db_models/risk_history.py)
- [backend/db_models/alert.py](backend/db_models/alert.py)
- [backend/services/risk_evaluator.py](backend/services/risk_evaluator.py)
- [backend/routers/risk.py](backend/routers/risk.py)

### 6. Simulation & What-If Analysis Engine

**Model potential crises and test protocol resilience under stress scenarios.**

- **Dynamic Risk Simulation**: Model impact of TVL changes, volume shocks, volatility spikes, reserve imbalances
- **Preset Crisis Scenarios**: Pre-configured scenarios for rapid what-if testing
  - Market Crash (70% TVL drop)
  - Black Swan Event (150% volatility spike)
  - Liquidity Crisis (80% volume reduction)
  - Reserve Depletion (40% reserve loss)
- **Custom Scenario Creation**: Define arbitrary parameter combinations
- **Real-Time Simulation Results**: Instant risk recalculation with shock parameters
- **Comparison Reporting**: Before/after analysis of risk impact

Key Modules:
- [backend/services/simulation_service.py](backend/services/simulation_service.py)
- [backend/routers/risk.py](backend/routers/risk.py) - `/api/risk/simulate` endpoints

### 7. Cross-Protocol Contagion Analysis

**Model systemic risk and protocol interdependencies during crises.**

- **Contagion Graph Model**: Model how risk propagates between connected protocols
- **Timeline Event Injection**: Inject crisis events with temporal ordering
- **Cross-Protocol Impact**: Track which protocols are most vulnerable to external shocks
- **Contagion Scenarios**: Pre-defined crisis narratives (e.g., "anchor cascade")
- **Systemic Risk Metrics**: Identify key dependencies and single points of failure

Key Modules:
- [backend/contagion_simulator.py](backend/contagion_simulator.py)
- [backend/routers/contagion.py](backend/routers/contagion.py)

### 8. Crisis Replay & Narrative Generation

**Reconstruct historical crises and generate natural language narratives.**

- **Crisis Replay System**: Re-simulate historical risk events with detailed timeline
- **Narrative Generation**: AI-powered natural language descriptions of crisis progression
- **Timeline Events**: Timestamped events with risk transitions and key inflection points
- **Pattern Recognition**: Learn from past crises to predict future risks

Key Modules:
- [backend/crisis_replay.py](backend/crisis_replay.py)
- [backend/narrative_generator.py](backend/narrative_generator.py)
- [backend/routers/contagion.py](backend/routers/contagion.py)

### 9. Threat Intelligence & Wallet Watchdog

**Detect suspicious activity and monitor high-risk wallets.**

- **Threat Intelligence Feed**: Real-time alerts on anomalous protocol behavior
- **Wallet Watchdog System**: Track suspicious wallets and their transaction patterns
- **Transaction Simulation**: Simulate wallet actions to predict impact
- **Risk Context Integration**: Link threats to protocol risk scores
- **Operational Triage Pages**: Dashboard for investigating suspicious activity

Key Modules:
- [backend/threat_intelligence.py](backend/threat_intelligence.py)
- [backend/wallet_watchdog.py](backend/wallet_watchdog.py)
- [backend/routers/wallet_watchdog.py](backend/routers/wallet_watchdog.py)

### 10. AI Risk Guardian - Autonomous Monitoring Agent

**Gemini-powered autonomous agent that investigates risks and triggers defenses.**

- **Autonomous Monitoring Cycles**: Runs continuously to investigate emerging risks
- **Tool-Driven Investigation Flow**:
  1. Collect current protocol risks
  2. Inspect high-risk protocol details
  3. Check risk trends and history
  4. Review recent alerts and anomalies
  5. Decide on defensive actions
- **Real-Time Streaming**: SSE endpoint for live agent reasoning and tool execution
- **Agent Action Logging**: Complete audit trail of all agent decisions and actions
- **Session History**: Track all agent investigation sessions with full context
- **Tool Support**: Integration with risk endpoints, alert systems, and defense mechanisms
- **Thought Streaming**: Watch the agent's reasoning process in real-time

Key Modules:
- [backend/agent/risk_guardian.py](backend/agent/risk_guardian.py)
- [backend/routers/agent.py](backend/routers/agent.py)
- [backend/db_models/agent_log.py](backend/db_models/agent_log.py)
- [frontend/pages/agent.tsx](frontend/pages/agent.tsx)

### 11. Auto-Defense & Emergency Actions

**Automated and manual defense workflows for protecting protocols.**

- **Defense Status API**: Check current defense state and pool pause status
- **Manual Defense Triggers**: Manually trigger per-pool defense actions
- **Emergency Pause/Unpause**: Rapid response actions connected to chain execution
- **Defense Action Logging**: Complete history of all defensive measures taken
- **Chain Integration**: Execute defense actions on Stellar Soroban contracts
- **Emergency Workflow**: Multi-step process for safe, reversible emergency responses

Key Modules:
- [backend/auto_defense.py](backend/auto_defense.py)
- [backend/routers/defense.py](backend/routers/defense.py)
- [backend/chain_actions.py](backend/chain_actions.py)
- [backend/db_models/defense_log.py](backend/db_models/defense_log.py)

### 12. Proof of Prediction & On-Chain Verifiability

**Cryptographically signed risk predictions with blockchain verification.**

- **Signed Inference Payloads**: Every prediction is cryptographically signed
- **On-Chain Submission**: Risk proofs submitted to Stellar Soroban oracle contracts
- **Submission Tracking**: Monitor pending, validated, and false-positive predictions
- **Proof Statistics**: Aggregated metrics on proof submissions and validations
- **Selective Submission**: High-risk predictions automatically submitted
- **Replay Protection**: Nonce-based protection against transaction replays
- **Explorer Links**: Full Stellar explorer URLs for on-chain verification
- **Proof Lifecycle**: Track predictions from inference through validation

Key Modules:
- [backend/signer.py](backend/signer.py) - Cryptographic signing
- [backend/submit_to_chain.py](backend/submit_to_chain.py) - Chain submission
- [backend/routers/submissions.py](backend/routers/submissions.py)
- [backend/db_models/submission.py](backend/db_models/submission.py)
- [frontend/pages/proof-of-prediction.tsx](frontend/pages/proof-of-prediction.tsx)

### 13. Smart Contract Infrastructure (Stellar Soroban)

**Oracle and consumer contracts for on-chain risk integration.**

#### VeriRisk Oracle Contract
- Stores latest risk record per protocol
- Validates signatures using ECDSA recovery
- Enforces nonce-based replay protection
- Implements pause/unpause controls
- Maintains ledger sequence for staleness checks
- [contracts/stellar/oracle/src/lib.rs](contracts/stellar/oracle/src/lib.rs)

#### Consumer Demo Contract
- Sample risk-aware consumer implementation
- Reads oracle risk scores to gate deposit actions
- Demonstrates programmatic risk-based decision making
- [contracts/stellar/consumer/src/lib.rs](contracts/stellar/consumer/src/lib.rs)

#### Deployment & Testing
- Rust/WASM compilation targeting Soroban
- Full test suite with scenario testing
- Automated deployment scripts (Bash & PowerShell)
- Deployment metadata storage
- [contracts/stellar/Cargo.toml](contracts/stellar/Cargo.toml)
- [contracts/stellar/deploy.sh](contracts/stellar/deploy.sh) | [deploy.ps1](contracts/stellar/deploy.ps1)

### 14. Operations Console Frontend

**Comprehensive Next.js operations dashboard with real-time updates and visualizations.**

**Core Pages:**
- [**Dashboard** (index.tsx)](frontend/pages/index.tsx) - Executive overview with key metrics
- [**Protocols List** (protocols/index.tsx)](frontend/pages/protocols/index.tsx) - All monitored protocols with risk scores
- [**Protocol Details** (protocols/[pool_id].tsx)](frontend/pages/protocols/[pool_id].tsx) - Deep dive into individual protocol risk
- [**Alerts** (alerts.tsx)](frontend/pages/alerts.tsx) - Real-time alert management and filtering
- [**Risk Heatmap** (heatmap.tsx)](frontend/pages/heatmap.tsx) - Visual risk distribution across ecosystem
- [**Simulations** (simulation.tsx)](frontend/pages/simulation.tsx) - What-if scenario testing interface
- [**Contagion Analysis** (contagion.tsx)](frontend/pages/contagion.tsx) - Cross-protocol risk propagation
- [**Crisis Replay** (crisis-replay.tsx)](frontend/pages/crisis-replay.tsx) - Historical crisis reconstruction
- [**Proof of Prediction** (proof-of-prediction.tsx)](frontend/pages/proof-of-prediction.tsx) - On-chain verification dashboard
- [**Threat Intelligence** (threat-intel.tsx)](frontend/pages/threat-intel.tsx) - Suspicious activity feed
- [**Wallet Watchdog** (wallet-watchdog.tsx)](frontend/pages/wallet-watchdog.tsx) - Monitored wallet tracker
- [**AI Risk Guardian** (agent.tsx)](frontend/pages/agent.tsx) - Live autonomous agent monitoring
- [**Admin Panel** (admin.tsx)](frontend/pages/admin.tsx) - System management and configuration
- [**Architecture Docs** (architecture.tsx)](frontend/pages/architecture.tsx) - Visual system overview
- [**Comparison** (comparison.tsx)](frontend/pages/comparison.tsx) - Multi-protocol comparison

**Technical Stack:**
- Next.js 14 with TypeScript
- Tailwind CSS for styling
- Framer Motion for animations
- Recharts for data visualization
- Real-time data with SSE streaming
- Responsive design for mobile/tablet/desktop

---

## 🏛️ System Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        VeriRisk Full Stack                              │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  ┌───────────────────────────────────────────────────────────────────┐  │
│  │  Data Sources (18 Protocols)                                      │  │
│  │  DeFiLlama API → Retry Logic → Validation → Synthetic Fallback   │  │
│  └──────────────────────────┬──────────────────────────────────────┘  │
│                              │                                          │
│  ┌──────────────────────────▼──────────────────────────────────────┐  │
│  │  Feature Engineering Engine                                      │  │
│  │  • Basic Time-Series (TVL, Volume, Volatility)                  │  │
│  │  • Advanced Features (Anomalies, Momentum, Reserve Ratios)      │  │
│  │  • Feature Registry with Metadata                               │  │
│  └──────────────────────────┬──────────────────────────────────────┘  │
│                              │                                          │
│  ┌──────────────────────────▼──────────────────────────────────────┐  │
│  │  Risk Evaluator Service                                          │  │
│  │  ┌──────────────┐  ┌──────────────┐  ┌─────────────────────┐   │  │
│  │  │  XGBoost     │  │  SHAP        │  │  Alert Engine       │   │  │
│  │  │  Model       │→ │  Explainer   │→ │  (Threshold-based)  │   │  │
│  │  │  Inference   │  │  (Top-3      │  │                     │   │  │
│  │  │              │  │   Features)  │  │  • HIGH_RISK        │   │  │
│  │  └──────────────┘  └──────────────┘  │  • EARLY_WARNING    │   │  │
│  │                                       │  • ESCALATION       │   │  │
│  │                                       └─────────────────────┘   │  │
│  └──────────────────────────┬──────────────────────────────────────┘  │
│                              │                                          │
│  ┌──────────────┬────────────┴────────────┬───────────────┐            │
│  │              │                         │               │            │
│  ▼              ▼                         ▼               ▼            │
│  │     Risk    │   Simulation    │  AI Agent     │  Defense  │        │
│  │  Database   │   Engine        │  (Autonomous) │  Actions  │        │
│  │             │                 │               │           │        │
│  │ • Snapshots │ • What-if       │ • Tool Use    │ • Pause   │        │
│  │ • History   │ • Scenarios     │ • Streaming   │ • Unpause │        │
│  │ • Alerts    │ • Contagion     │ • History     │ • Chain   │        │
│  │             │ • Crisis Replay │               │  Actions  │        │
│  └──────────────┴─────────────────────────┴───────────────┘            │
│                              │                                          │
│  ┌──────────────────────────▼──────────────────────────────────────┐  │
│  │  API Layer (FastAPI - 50+ endpoints)                            │  │
│  │  • REST endpoints for all operations                            │  │
│  │  • SSE streaming for agent/alerts                              │  │
│  │  • WebSocket support for real-time feeds                       │  │
│  └──────────────────────────┬──────────────────────────────────────┘  │
│                              │                                          │
│  ┌──────────────────────────▼──────────────────────────────────────┐  │
│  │  Chain Adapter (Stellar Integration)                            │  │
│  │  • Stellar SDK client                                           │  │
│  │  • Soroban contract interface                                   │  │
│  │  • Signature verification                                       │  │
│  │  • Nonce management                                             │  │
│  └──────────────────────────┬──────────────────────────────────────┘  │
│                              │                                          │
│  ┌──────────────────────────▼──────────────────────────────────────┐  │
│  │  Stellar Soroban Contracts                                      │  │
│  │  ┌──────────────────────┐  ┌─────────────────────────────────┐ │  │
│  │  │ VeriRisk Oracle      │  │ Consumer Demo Contract          │ │  │
│  │  │ • Stores risk records│  │ • Risk-based access control    │ │  │
│  │  │ • Replay protection  │  │ • Deposit gating               │ │  │
│  │  │ • Pause controls     │  │ • Policy enforcement           │ │  │
│  │  └──────────────────────┘  └─────────────────────────────────┘ │  │
│  └──────────────────────────────────────────────────────────────────┘  │
│                              │                                          │
│  ┌──────────────────────────▼──────────────────────────────────────┐  │
│  │  Stellar Testnet / Soroban RPC                                  │  │
│  │  • On-chain verification                                        │  │
│  │  • Ledger sequencing                                            │  │
│  │  • Explorer integration (stellar.expert)                        │  │
│  └──────────────────────────────────────────────────────────────────┘  │
│                              │                                          │
│  ┌──────────────────────────▼──────────────────────────────────────┐  │
│  │  Frontend (Next.js Operations Console)                          │  │
│  │  • 15 pages covering all operational workflows                  │  │
│  │  • Real-time data streaming                                     │  │
│  │  • Interactive visualizations                                   │  │
│  │  • Responsive design                                            │  │
│  └──────────────────────────────────────────────────────────────────┘  │
│                                                                          │
└─────────────────────────────────────────────────────────────────────────┘

Scheduler (APScheduler):
┌─ Fetch data every 5 minutes
├─ Predict risks every 10 minutes
├─ Evaluate alerts every 10 minutes
├─ Full cycle every 30 minutes
└─ Custom job scheduling support
```

### Data Flow
```
Real Protocols (DeFiLlama API)
         ↓ (with retry & fallback)
    Snapshots (Database)
         ↓
Feature Engine (10+ features)
         ↓
XGBoost Model (Inference)
         ↓
Risk Scores + SHAP Explanations
         ↓ (persisted)
Risk History (Time-series DB)
         ↓ (threshold check)
Alert Engine (Severity-based)
         ↓ (branching)
    ┌────┴────┬─────────┐
    ▼         ▼         ▼
  Alert   Simulation  Agent    Defense    On-Chain
  Logs    Engine      Tools    Triggers   Submission
    ▼         ▼         ▼        ▼         ▼
 Frontend  What-If  Autonomous Guardian   Oracle Contract
 Dashboard Scenarios Monitoring  Actions   Consumer Actions
```

---

## 🔌 API Endpoints Reference

### Core Health & Status
- **GET /health** - Service readiness and data freshness

### Risk Operations (15 endpoints)
- **GET /api/risk/latest/{pool_id}** - Latest risk score and explanation
- **GET /api/risk/history/{pool_id}** - Historical risk progression
- **GET /api/risk/alerts** - All alerts with filtering options
- **GET /api/risk/summary** - Portfolio-level risk aggregation
- **GET /api/risk/heatmap** - Risk distribution across protocols
- **GET /api/risk/time-to-failure/{pool_id}** - Early-warning metrics
- **POST /api/risk/predict/{pool_id}** - Single protocol prediction
- **POST /api/risk/predict-all** - Batch prediction across all protocols
- **POST /api/risk/simulate** - What-if scenario analysis

### Model Transparency (3 endpoints)
- **GET /api/model/info** - Model architecture and metadata
- **GET /api/model/features** - Feature registry and descriptions
- **GET /api/model/architecture** - Complete model transparency

### Protocol Management (5 endpoints)
- **GET /api/protocols** - List all monitored protocols
- **GET /api/protocols/status** - Current protocol status
- **POST /api/protocols/fetch** - Manual data fetch trigger
- **GET /api/protocols/fetch-status** - Data freshness status
- **POST /api/protocols/train-model** - Model retraining

### Time-Series Data (2 endpoints)
- **GET /api/timeseries/{pool_id}** - Historical time-series data

### On-Chain Submissions & Proofs (4 endpoints)
- **GET /api/submissions** - Submission history
- **GET /api/proof-stats** - Proof statistics and success rates
- **GET /api/predictions-for-submission** - Pending predictions
- **POST /api/submit-predictions** - Manual submission trigger
- **POST /api/infer_and_sign** - Infer and cryptographically sign
- **POST /api/push_chain** - Full infer → sign → submit flow

### Simulation & Contagion (4 endpoints)
- **GET /api/risk/simulate/presets** - Available crisis scenarios
- **POST /api/risk/simulate** - Custom scenario simulation
- **GET /api/contagion-simulate/presets** - Contagion scenarios
- **POST /api/contagion-simulate** - Cross-protocol contagion analysis

### Threat Intelligence & Watchdog (5 endpoints)
- **GET /api/threat-intelligence** - Threat feed
- **GET /api/threat-intel** - Intelligence summary
- **GET /api/wallet-watchdog** - Monitored wallets
- **POST /api/wallet-watchdog/add** - Add wallet to monitoring
- **POST /api/wallet-watchdog/simulate-transaction** - Simulate wallet action
- **POST /api/wallet-watchdog/reset-simulation** - Reset simulation state

### Defense Operations (3 endpoints)
- **GET /api/defense/status** - Current defense state
- **GET /api/defense/log** - Defense action history
- **POST /api/defense/trigger/{pool_id}** - Trigger pool defense

### AI Risk Guardian Agent (3 endpoints)
- **POST /api/agent/run** - Start autonomous monitoring cycle
- **GET /api/agent/stream/{session_id}** - SSE stream of agent reasoning
- **GET /api/agent/history** - All agent sessions
- **GET /api/agent/history/{session_id}** - Specific session details

### Crisis Analysis (2 endpoints)
- **POST /api/crisis-replay** - Reconstruct historical crisis
- **POST /api/narrative/{pool_id}** - Generate crisis narrative

---

## 💾 Database Models

---

## 💾 Database Models

**SQLAlchemy ORM models for data persistence:**

- [Snapshot](backend/db_models/) - Protocol snapshot data (TVL, volume, reserves, etc.)
- [RiskHistory](backend/db_models/risk_history.py) - Risk score history with timestamps
- [Alert](backend/db_models/alert.py) - Risk alerts with severity and status
- [AgentLog](backend/db_models/agent_log.py) - Autonomous agent decision logs
- [DefenseLog](backend/db_models/defense_log.py) - Defense action history
- [Submission](backend/db_models/) - On-chain submission tracking
- [Proof](backend/db_models/) - Prediction proof lifecycle

---

## 🛠️ Technology Stack

### Backend
- **Framework**: FastAPI (async, high-performance REST)
- **ORM**: SQLAlchemy (database models and queries)
- **Scheduling**: APScheduler (background jobs and automation)
- **Streaming**: Server-Sent Events (SSE) for real-time agent reasoning
- **Async**: asyncio, aiohttp for concurrent operations

### Machine Learning
- **Model**: XGBoost (gradient boosting for risk scoring)
- **Explainability**: SHAP (SHapley Additive exPlanations) for feature attribution
- **Data**: pandas, numpy (numerical computing)
- **Preprocessing**: scikit-learn (feature scaling, encoding)

### Blockchain & Chain Integration
- **Network**: Stellar Testnet (soroban-rpc)
- **SDK**: stellar-sdk (Python client)
- **Smart Contracts**: Soroban (Rust, WASM)
- **Indexing**: Stellar Horizon API
- **Explorer**: stellar.expert (testnet links)
- **Signing**: ECDSA cryptographic signing

### Frontend
- **Framework**: Next.js 14 (React, SSR)
- **Language**: TypeScript (type-safe development)
- **Styling**: Tailwind CSS (utility-first CSS)
- **Animations**: Framer Motion (smooth UI transitions)
- **Charts**: Recharts (interactive data visualization)
- **HTTP**: Fetch API, EventSource (SSE)

### Infrastructure
- **Containerization**: Docker
- **Orchestration**: Docker Compose
- **Database**: SQLite (local) / PostgreSQL (production-ready)

---

## 📁 Directory Structure

```
EL-second-year/
├── README.md                          # This file
├── docker-compose.yml                 # Multi-service deployment
├── .env.example                       # Environment template
│
├── backend/                           # Python FastAPI server
│   ├── api_server.py                 # Main FastAPI app
│   ├── server.py                     # Alternative server entry
│   ├── scheduler.py                  # APScheduler jobs
│   ├── database.py                   # SQLAlchemy setup
│   ├── config.py                     # Configuration
│   │
│   ├── data_fetcher.py               # Data pipeline orchestration
│   ├── fetch_real_protocols.py       # DeFiLlama API integration
│   ├── protocols.py                  # Protocol definitions
│   │
│   ├── model_trainer.py              # XGBoost training
│   ├── model_server.py               # Inference engine
│   │
│   ├── agent/
│   │   ├── risk_guardian.py          # Gemini-powered autonomous agent
│   │   └── __init__.py
│   │
│   ├── chain/
│   │   ├── adapter.py                # Chain adapter interface
│   │   ├── stellar_adapter.py        # Stellar implementation
│   │   └── __init__.py
│   │
│   ├── db_models/
│   │   ├── risk_history.py           # Risk history model
│   │   ├── alert.py                  # Alert model
│   │   ├── agent_log.py              # Agent log model
│   │   ├── defense_log.py            # Defense action log
│   │   └── __init__.py
│   │
│   ├── features/
│   │   ├── basic_timeseries.py       # Time-series features
│   │   ├── advanced_features.py      # Advanced indicators
│   │   └── __init__.py
│   │
│   ├── jobs/
│   │   ├── hourly_snapshot.py        # Hourly data job
│   │   └── __init__.py
│   │
│   ├── routers/
│   │   ├── protocols.py              # /api/protocols endpoints
│   │   ├── risk.py                   # /api/risk endpoints
│   │   ├── model_info.py             # /api/model endpoints
│   │   ├── timeseries.py             # /api/timeseries endpoints
│   │   ├── submissions.py            # /api/submissions endpoints
│   │   ├── contagion.py              # /api/contagion endpoints
│   │   ├── wallet_watchdog.py        # /api/wallet-watchdog endpoints
│   │   ├── defense.py                # /api/defense endpoints
│   │   ├── agent.py                  # /api/agent endpoints
│   │   └── __init__.py
│   │
│   ├── services/
│   │   ├── risk_evaluator.py         # Core risk evaluation
│   │   ├── explainability_service.py # SHAP explanations
│   │   ├── simulation_service.py     # What-if simulation
│   │   └── __init__.py
│   │
│   ├── signer.py                     # Cryptographic signing
│   ├── submit_to_chain.py            # On-chain submission
│   ├── chain_actions.py              # Defense chain actions
│   ├── auto_defense.py               # Auto-defense logic
│   ├── threat_intelligence.py        # Threat feeds
│   ├── wallet_watchdog.py            # Wallet monitoring
│   ├── contagion_simulator.py        # Contagion modeling
│   ├── crisis_replay.py              # Crisis reconstruction
│   ├── narrative_generator.py        # Crisis narratives
│   │
│   ├── docs/
│   │   ├── PHASE_2_REPORT.md         # Phase 2 details
│   │   ├── PHASE_3_REPORT.md         # Phase 3 details
│   │   └── TESTING_PLAYBOOK_PHASE1_3.md # Testing guide
│   │
│   ├── scripts/
│   │   └── debug_timeseries.py       # Debugging utilities
│   │
│   ├── results/
│   │   └── backtest_results.json     # Backtest outputs
│   │
│   ├── requirements.txt              # Production dependencies
│   ├── requirements_clean.txt        # Clean dependency list
│   ├── Dockerfile                    # Container definition
│   ├── REALTIME_DATA_GUIDE.md        # Real-time data implementation
│   ├── RUN_GUIDE.md                  # Setup and run guide
│   └── .venv/                        # Python virtual environment
│
├── frontend/                         # Next.js TypeScript app
│   ├── pages/
│   │   ├── index.tsx                # Dashboard (home)
│   │   ├── protocols/
│   │   │   ├── index.tsx            # Protocols list
│   │   │   └── [pool_id].tsx        # Protocol details
│   │   ├── alerts.tsx               # Alert management
│   │   ├── heatmap.tsx              # Risk heatmap
│   │   ├── simulation.tsx           # What-if scenarios
│   │   ├── contagion.tsx            # Contagion analysis
│   │   ├── crisis-replay.tsx        # Crisis reconstruction
│   │   ├── proof-of-prediction.tsx  # On-chain proofs
│   │   ├── threat-intel.tsx         # Threat intelligence
│   │   ├── wallet-watchdog.tsx      # Wallet monitoring
│   │   ├── agent.tsx                # AI Risk Guardian
│   │   ├── admin.tsx                # Admin panel
│   │   ├── architecture.tsx         # Architecture visualization
│   │   └── comparison.tsx           # Multi-protocol comparison
│   │
│   ├── components/
│   │   ├── ModelTransparencyPanel.tsx
│   │   └── [other UI components]
│   │
│   ├── hooks/
│   │   └── [React hooks]
│   │
│   ├── styles/
│   │   └── [CSS files]
│   │
│   ├── package.json                 # NPM dependencies
│   ├── tsconfig.json                # TypeScript config
│   ├── next.config.js               # Next.js config
│   ├── tailwind.config.js           # Tailwind config
│   ├── postcss.config.js            # PostCSS config
│   ├── next-env.d.ts                # TypeScript definitions
│   ├── Dockerfile                   # Container definition
│   └── .env.local.example           # Environment template
│
├── contracts/                       # Stellar Soroban contracts
│   ├── stellar/
│   │   ├── oracle/
│   │   │   └── src/lib.rs           # VeriRisk Oracle contract
│   │   ├── consumer/
│   │   │   └── src/lib.rs           # Consumer demo contract
│   │   ├── Cargo.toml               # Rust workspace config
│   │   ├── deploy.sh                # Bash deployment script
│   │   ├── deploy.ps1               # PowerShell deployment script
│   │   ├── test/                    # Contract tests
│   │   └── [contract configuration]
│   │
│   ├── deployments/
│   │   └── [deployment metadata]
│   │
│   ├── artifacts/                   # Compiled contract artifacts
│   ├── cache/                       # Build cache
│   └── scripts/                     # Deployment helpers
│
├── docs/                            # Documentation
│   ├── ARCHITECTURE.md              # System architecture
│   ├── API.md                       # API reference
│   ├── DEPLOYMENT_GUIDE.md          # Production deployment
│   ├── QUICKSTART.md                # Quick start guide
│   └── threat_model.md              # Security threat model
│
├── models/                          # ML model artifacts
│   ├── xgb_veririsk_v1_metadata.json
│   └── xgb_veririsk_v2_predictive_metadata.json
│
├── deployment/                      # Deployment utilities
│   └── ipfs_uploader.py             # IPFS deployment helper
│
├── experiments/                     # Research & experimentation
│   └── backtest.py                  # Backtesting scripts
│
├── tests/                           # Test suite
│   ├── test_e2e.py                 # End-to-end tests
│   └── test.md                     # Testing notes
│
├── scripts/                         # Utility scripts
│   ├── setup.sh                    # Setup automation
│   └── test-e2e.sh                 # E2E test runner
│
├── alembic/                        # Database migrations
│   └── versions/                   # Migration scripts
│
└── .github/                        # GitHub configuration
```

---

## 🚀 Quick Start

### Option A: Docker Compose (Recommended)

```bash
# Clone repository
git clone <repo>
cd EL-second-year

# Configure environment
cp backend/.env.example backend/.env
cp frontend/.env.local.example frontend/.env.local

# Edit .env files with your Stellar credentials (optional for demo)

# Start all services
docker-compose up --build

# Access services
# Frontend: http://localhost:3000
# Backend API: http://localhost:8001
# API Docs: http://localhost:8001/docs
```

### Option B: Local Development

#### Backend Setup

```bash
cd backend

# Create Python 3.10+ virtual environment
python -m venv .venv

# Activate (Linux/Mac)
source .venv/bin/activate
# Activate (Windows)
.\.venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Configure environment
cp .env.example .env
# Edit .env with your settings

# Start FastAPI server
uvicorn api_server:app --host 0.0.0.0 --port 8001 --reload

# API available at http://localhost:8001
# Interactive docs at http://localhost:8001/docs
```

#### Frontend Setup

```bash
cd frontend

# Install dependencies
npm install
# or with yarn
yarn install

# Configure environment
cp .env.local.example .env.local
# NEXT_PUBLIC_BACKEND_API=http://localhost:8001

# Start development server
npm run dev
# or with yarn
yarn dev

# Frontend available at http://localhost:3000
```

#### Smart Contracts (Optional)

```bash
cd contracts/stellar

# Install Rust and Soroban target
rustup target add wasm32v1-none

# Build contracts
cargo build --workspace --target wasm32v1-none --release

# Test contracts
cargo test --workspace

# Deploy to Stellar testnet (with identity configured)
./deploy.sh  # Linux/Mac
.\deploy.ps1 # Windows PowerShell
```

---

## 📋 Environment Variables

### Backend (backend/.env)

```env
# Stellar Chain Configuration
STELLAR_SIGNER_SECRET_KEY=<your-secret-key>
STELLAR_ORACLE_CONTRACT_ID=<contract-address>
STELLAR_CONSUMER_CONTRACT_ID=<contract-address>
STELLAR_NETWORK=stellar-testnet
STELLAR_RPC_URL=https://soroban-testnet.stellar.org
STELLAR_HORIZON_URL=https://horizon-testnet.stellar.org

# AI Agent (Optional)
GEMINI_API_KEY=<your-gemini-api-key>

# Data Providers (Optional)
DEFILAMA_API_KEY=<optional>

# Database
DATABASE_URL=sqlite:///veririsk.db
# or PostgreSQL: postgresql://user:password@localhost:5432/veririsk

# Server
API_PORT=8001
API_HOST=0.0.0.0
DEBUG=false
```

### Frontend (frontend/.env.local)

```env
NEXT_PUBLIC_BACKEND_API=http://localhost:8001
```

---

## 🧪 Testing

### Unit Tests

```bash
cd backend
pytest
```

### Integration Tests

```bash
# End-to-end test suite
cd tests
python test_e2e.py

# or with script
bash scripts/test-e2e.sh
```

### Data Fetching Tests

```bash
cd backend
python test_data_fetching.py
```

### Testing Documentation

See [TESTING_PLAYBOOK_PHASE1_3.md](backend/docs/TESTING_PLAYBOOK_PHASE1_3.md) for comprehensive testing guide.

---

## 📚 Documentation

- [Architecture Overview](docs/ARCHITECTURE.md) - System design and data flow
- [API Reference](docs/API.md) - Detailed endpoint documentation
- [Deployment Guide](docs/DEPLOYMENT_GUIDE.md) - Production deployment
- [Quick Start](docs/QUICKSTART.md) - Getting started guide
- [Threat Model](docs/threat_model.md) - Security considerations
- [Phase 2 Report](backend/docs/PHASE_2_REPORT.md) - Data & modeling details
- [Phase 3 Report](backend/docs/PHASE_3_REPORT.md) - Risk & alerting details
- [Real-Time Data Guide](backend/REALTIME_DATA_GUIDE.md) - Data pipeline implementation
- [Run Guide](backend/RUN_GUIDE.md) - Setup and execution details

---

## 🔐 Security Features

- **Cryptographic Signing**: ECDSA signatures on all chain submissions
- **Replay Protection**: Nonce-based transaction replay protection
- **Stellar Integration**: Verifiable on-chain proof storage
- **Emergency Controls**: Rapid pause/unpause workflows
- **Audit Trail**: Complete logging of all operational decisions
- **Input Validation**: Comprehensive API input validation
- **Environment Isolation**: Secrets management via environment variables

---

## 📊 Key Metrics & Monitoring

The system provides comprehensive monitoring endpoints:

```
GET /health
├── service_status: "running" | "error"
├── data_freshness: timestamp
├── live_data_percentage: 0-100%
├── model_status: "loaded" | "error"
├── signer_status: "active" | "error"
└── scheduler_status: "active" | "error"

GET /api/risk/summary
├── total_protocols: 18
├── high_risk_count: number
├── medium_risk_count: number
├── low_risk_count: number
├── total_tvl: USD amount
└── average_risk_score: 0-100
```

---

## 🔄 Typical Operational Workflow

1. **System Startup**
   - Backend initializes database, loads ML models
   - Scheduler starts automatic data fetching and risk evaluation
   - Frontend connects to backend API

2. **Data Collection**
   - Every 5 minutes: Fetch protocol data from DeFiLlama
   - Every 10 minutes: Compute features and run risk inference
   - Every 10 minutes: Evaluate alert thresholds

3. **Risk Monitoring**
   - Risk scores persisted to database
   - Alerts generated on threshold crossing
   - Dashboard updated in real-time via API

4. **Autonomous Response** (if AI agent enabled)
   - Agent analyzes high-risk protocols
   - Investigates anomalies using tools
   - Recommends or triggers defense actions

5. **On-Chain Submission** (if chain integration configured)
   - High-risk predictions selected
   - Payloads cryptographically signed
   - Submitted to Stellar Soroban oracle

6. **Defense Execution** (if emergency triggered)
   - Pool pause status updated
   - Chain contract pause action invoked
   - Defense log persisted with full audit trail

---

## 🆘 Troubleshooting

### Backend Won't Start

```bash
# Check Python version (requires 3.10+)
python --version

# Check dependencies
pip install -r requirements.txt

# Check database
rm veririsk.db  # Reset database if corrupted
python api_server.py
```

### Data Not Fetching

```bash
# Check DeFiLlama API availability
curl https://api.llama.fi/protocols

# Check logs for errors
# See backend console output for detailed logs
```

### Model Loading Failed

```bash
# Download model artifacts
# Models should be in backend/models/ directory

# Check model metadata
ls -la models/
```

### Frontend Can't Connect to API

```bash
# Verify backend is running
curl http://localhost:8001/health

# Check frontend environment
cat frontend/.env.local
# Ensure NEXT_PUBLIC_BACKEND_API is correct
```

### Contract Deployment Issues

```bash
# Verify Stellar identity
stellar keys list

# Check Stellar testnet balance (need for fees)
# Request testnet funds at stellar.org/testnet-faucet

# Verify RPC endpoint
curl https://soroban-testnet.stellar.org/health
```

---

## 📈 Performance & Scalability

- **Data Pipeline**: Processes 18 protocols in ~5 minutes
- **ML Inference**: XGBoost model runs in <100ms per protocol
- **Alert Generation**: Evaluates 18 protocols in <1 second
- **API Response**: Most endpoints respond in <100ms
- **Concurrent Users**: Handles 100+ concurrent frontend connections
- **Database**: SQLite for development, PostgreSQL for production

---

## 🤝 Contributing

VeriRisk is built as an academic/research project. Contributions welcome for:

- Additional protocol integrations
- Improved risk models and features
- Enhanced UI/UX components
- Additional chain integrations
- Performance optimizations
- Documentation improvements

---

## 📝 License

This project is provided for educational and research purposes.

---

## 👥 Support & Community

For questions and support:

- Check the [documentation](docs/)
- Review the [API reference](docs/API.md)
- See [QUICKSTART.md](docs/QUICKSTART.md)
- Inspect backend logs for debugging
- Review test files for implementation examples

---

## 🎓 Academic Context

VeriRisk was developed as a comprehensive DeFi risk management platform demonstrating:

- Advanced ML pipeline design with explainability
- Blockchain integration on Stellar Soroban
- Real-time data systems and streaming architectures
- Autonomous agent implementation with Gemini API
- Production-ready full-stack application development
- Comprehensive testing and deployment practices

**Current Status**: ✅ Production-Ready (Stellar Migration Complete)  
**Last Updated**: April 2026  
**Python Version**: 3.10+  
**Node Version**: 18+

---
