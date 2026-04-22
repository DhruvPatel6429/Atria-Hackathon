#!/usr/bin/env python3
"""Cross-protocol contagion simulation engine for systemic DeFi risk."""

from copy import deepcopy
from datetime import datetime
from typing import Any, Dict, List

from sqlalchemy import desc

from database import SessionLocal

try:
    from db_models.risk_history import RiskHistory
except Exception:
    RiskHistory = None


PROTOCOL_GRAPH: Dict[str, Dict[str, Any]] = {
    "aave_v3_mainnet": {
        "name": "Aave V3",
        "tvl": 6_800_000_000,
        "connected_to": [
            {
                "protocol": "uniswap_v3_mainnet",
                "connection_type": "LIQUIDITY_DEPENDENCY",
                "exposure_pct": 23,
                "description": "Aave uses Uniswap V3 pools as price oracles",
            },
            {
                "protocol": "curve_finance",
                "connection_type": "COLLATERAL_OVERLAP",
                "exposure_pct": 31,
                "description": "34% of Aave collateral is Curve LP tokens",
            },
        ],
    },
    "uniswap_v3_mainnet": {
        "name": "Uniswap V3",
        "tvl": 4_200_000_000,
        "connected_to": [
            {
                "protocol": "aave_v3_mainnet",
                "connection_type": "PRICE_FEED",
                "exposure_pct": 15,
                "description": "Uniswap TWAP used as price feed by Aave",
            },
            {
                "protocol": "compound_v3",
                "connection_type": "LIQUIDITY_DEPENDENCY",
                "exposure_pct": 19,
                "description": "Compound sources liquidity from Uniswap pools",
            },
        ],
    },
    "curve_finance": {
        "name": "Curve Finance",
        "tvl": 2_100_000_000,
        "connected_to": [
            {
                "protocol": "aave_v3_mainnet",
                "connection_type": "COLLATERAL_OVERLAP",
                "exposure_pct": 28,
                "description": "Curve LP tokens used as Aave collateral",
            },
            {
                "protocol": "convex_finance",
                "connection_type": "YIELD_DEPENDENCY",
                "exposure_pct": 67,
                "description": "Convex routes 67% of yield through Curve",
            },
        ],
    },
    "compound_v3": {
        "name": "Compound V3",
        "tvl": 890_000_000,
        "connected_to": [
            {
                "protocol": "uniswap_v3_mainnet",
                "connection_type": "PRICE_FEED",
                "exposure_pct": 22,
                "description": "Compound uses Uniswap TWAP oracles",
            }
        ],
    },
    "convex_finance": {
        "name": "Convex Finance",
        "tvl": 1_400_000_000,
        "connected_to": [
            {
                "protocol": "curve_finance",
                "connection_type": "YIELD_DEPENDENCY",
                "exposure_pct": 71,
                "description": "Convex entirely dependent on Curve yields",
            }
        ],
    },
}

PRESET_SCENARIOS = [
    {
        "name": "Terra/Luna Style",
        "origin_protocol": "curve_finance",
        "shock_pct": 95,
        "description": "Severe stablecoin/liquidity unwind cascades through collateral loops.",
        "historical_reference": "UST/Anchor unwind (May 2022)",
    },
    {
        "name": "Flash Loan Attack",
        "origin_protocol": "aave_v3_mainnet",
        "shock_pct": 60,
        "description": "Collateral shock after exploit-driven drain and liquidation pressure.",
        "historical_reference": "Euler exploit shock propagation (Mar 2023)",
    },
    {
        "name": "Oracle Manipulation",
        "origin_protocol": "uniswap_v3_mainnet",
        "shock_pct": 75,
        "description": "Price-feed contamination spreads to lending protocols.",
        "historical_reference": "Mango-style oracle distortion dynamics (Oct 2022)",
    },
    {
        "name": "Celsius Liquidity Crunch",
        "origin_protocol": "aave_v3_mainnet",
        "shock_pct": 68,
        "description": "Large lender liquidity freeze creates cross-market collateral stress.",
        "historical_reference": "Celsius withdrawal freeze (Jun 2022)",
    },
    {
        "name": "3AC Forced Deleveraging",
        "origin_protocol": "curve_finance",
        "shock_pct": 72,
        "description": "Aggressive deleveraging triggers abrupt TVL drawdowns and feedback loops.",
        "historical_reference": "Three Arrows Capital unwind (Jun 2022)",
    },
    {
        "name": "FTX Liquidity Vacuum",
        "origin_protocol": "uniswap_v3_mainnet",
        "shock_pct": 82,
        "description": "Exchange confidence collapse drains liquidity and spikes systemic counterparty risk.",
        "historical_reference": "FTX insolvency contagion (Nov 2022)",
    },
]

FORMULA_EXPLAINER = {
    "contagion_from_collapsed": "exposure_pct * 0.6",
    "contagion_from_high_risk": "exposure_pct * 0.2 when connected risk > 70",
    "risk_update": "new_risk = min(95, previous_risk + contagion_score * 0.4)",
    "tvl_impact": "tvl_remaining_pct -= contagion_score * 0.3",
    "status_thresholds": {
        "HEALTHY": "risk <= 60",
        "STRESSED": "60 < risk <= 80",
        "CRITICAL": "risk > 80",
        "COLLAPSED": "origin protocol after initial shock",
    },
}

HISTORICAL_TRENDS = [
    "Collateral overlap amplifies drawdowns when LP tokens are used as borrow backing.",
    "Oracle-dependent lending markets inherit volatility from DEX liquidity shocks.",
    "Yield routers (e.g., convex-like structures) can transmit stress non-linearly.",
    "Liquidity withdrawals cluster in bursts, producing rapid risk-step transitions.",
]

CONNECTION_TYPE_ANALOGS = {
    "LIQUIDITY_DEPENDENCY": "Observed in post-FTX liquidity fragmentation where downstream pools de-risked quickly.",
    "COLLATERAL_OVERLAP": "Observed during Terra/3AC period where collateral loops accelerated liquidation pressure.",
    "PRICE_FEED": "Observed in multiple oracle incidents where manipulated DEX pricing leaked into lending risk.",
    "YIELD_DEPENDENCY": "Observed when yield aggregators suffered second-order stress from base protocol drawdowns.",
}


def _fallback_risk(protocol: str) -> float:
    defaults = {
        "aave_v3_mainnet": 35.0,
        "uniswap_v3_mainnet": 28.0,
        "curve_finance": 42.0,
        "compound_v3": 31.0,
        "convex_finance": 46.0,
    }
    return defaults.get(protocol, 30.0)


def get_current_risk(protocol: str) -> float:
    """Fetch latest model risk if available; otherwise use stable fallback values."""
    if RiskHistory is None:
        return _fallback_risk(protocol)

    db = SessionLocal()
    try:
        latest = (
            db.query(RiskHistory)
            .filter(RiskHistory.pool_id == protocol)
            .order_by(desc(RiskHistory.timestamp))
            .first()
        )
        if latest and latest.risk_score is not None:
            return round(float(latest.risk_score), 1)
        return _fallback_risk(protocol)
    except Exception:
        return _fallback_risk(protocol)
    finally:
        db.close()


def _status_from_risk(risk_score: float) -> str:
    if risk_score >= 80:
        return "CRITICAL"
    if risk_score >= 60:
        return "STRESSED"
    return "HEALTHY"


def simulate_contagion(origin_protocol: str, initial_shock_pct: float, steps: int = 6) -> List[Dict[str, Any]]:
    """Simulate shock propagation through protocol dependency graph."""
    if origin_protocol not in PROTOCOL_GRAPH:
        raise ValueError(f"Unknown protocol: {origin_protocol}")

    shock = max(0.0, min(float(initial_shock_pct), 100.0))
    steps = max(1, min(int(steps), 12))

    state: Dict[str, Dict[str, Any]] = {}
    for protocol in PROTOCOL_GRAPH:
        risk = get_current_risk(protocol)
        state[protocol] = {
            "risk_score": round(risk, 1),
            "tvl_remaining_pct": 100.0,
            "status": _status_from_risk(risk),
        }

    # Apply initial collapse immediately.
    state[origin_protocol]["risk_score"] = 95.0
    state[origin_protocol]["tvl_remaining_pct"] = round(max(0.0, 100.0 - shock), 1)
    state[origin_protocol]["status"] = "COLLAPSED"

    timeline: List[Dict[str, Any]] = [
        {
            "step": 0,
            "time_label": "T+0h",
            "state": deepcopy(state),
            "events": [
                f"{PROTOCOL_GRAPH[origin_protocol]['name']} collapses - {int(shock)}% TVL drained"
            ],
            "calc_trace": [
                {
                    "protocol": origin_protocol,
                    "base_risk": _fallback_risk(origin_protocol),
                    "contagion_score": 0.0,
                    "risk_delta": round(95.0 - _fallback_risk(origin_protocol), 1),
                    "tvl_impact": round(shock, 1),
                    "components": [],
                    "new_status": "COLLAPSED",
                }
            ],
            "historical_observations": [
                "Initial collapse stage mirrors first-leg confidence breaks in Terra/FTX style events."
            ],
            "total_tvl_at_risk": round(
                sum(
                    PROTOCOL_GRAPH[p]["tvl"] * (1 - state[p]["tvl_remaining_pct"] / 100)
                    for p in PROTOCOL_GRAPH
                ),
                2,
            ),
        }
    ]

    for step in range(1, steps + 1):
        new_state = deepcopy(state)
        events: List[str] = []
        calc_trace: List[Dict[str, Any]] = []
        historical_observations: List[str] = []

        for protocol, data in PROTOCOL_GRAPH.items():
            if state[protocol]["status"] == "COLLAPSED":
                continue

            contagion_score = 0.0
            sources: List[str] = []
            components: List[Dict[str, Any]] = []

            for connection in data["connected_to"]:
                connected = connection["protocol"]
                exposure = float(connection["exposure_pct"])
                multiplier = 0.0
                contribution = 0.0

                if state[connected]["status"] == "COLLAPSED":
                    multiplier = 0.6
                    contribution = exposure * multiplier
                    contagion_score += contribution
                    sources.append(PROTOCOL_GRAPH[connected]["name"])
                elif state[connected]["risk_score"] > 70:
                    multiplier = 0.2
                    contribution = exposure * multiplier
                    contagion_score += contribution
                    sources.append(PROTOCOL_GRAPH[connected]["name"])

                if multiplier > 0:
                    components.append(
                        {
                            "source_protocol": connected,
                            "source_name": PROTOCOL_GRAPH[connected]["name"],
                            "source_status": state[connected]["status"],
                            "exposure_pct": exposure,
                            "connection_type": connection["connection_type"],
                            "multiplier": multiplier,
                            "contribution": round(contribution, 2),
                            "formula": f"{exposure:.1f} * {multiplier:.1f} = {contribution:.2f}",
                            "historical_analog": CONNECTION_TYPE_ANALOGS.get(
                                connection["connection_type"],
                                "Cross-protocol risk linkage observed in prior cascading drawdowns.",
                            ),
                        }
                    )

            if contagion_score <= 0:
                continue

            prev_risk = float(state[protocol]["risk_score"])
            new_risk = min(95.0, prev_risk + contagion_score * 0.4)
            tvl_impact = contagion_score * 0.3
            new_tvl_pct = max(0.0, float(state[protocol]["tvl_remaining_pct"]) - tvl_impact)

            new_state[protocol]["risk_score"] = round(new_risk, 1)
            new_state[protocol]["tvl_remaining_pct"] = round(new_tvl_pct, 1)

            previous_status = state[protocol]["status"]
            if new_risk > 80:
                new_state[protocol]["status"] = "CRITICAL"
                if previous_status != "CRITICAL":
                    src = ", ".join(sorted(set(sources))) or "connected protocols"
                    events.append(
                        f"{PROTOCOL_GRAPH[protocol]['name']} enters CRITICAL state - contagion from {src}"
                    )
                    historical_observations.append(
                        f"{PROTOCOL_GRAPH[protocol]['name']} risk transition resembles accelerated insolvency feedback seen in 2022 deleveraging cycles."
                    )
            elif new_risk > 60:
                new_state[protocol]["status"] = "STRESSED"
                if previous_status == "HEALTHY":
                    src = ", ".join(sorted(set(sources))) or "connected protocols"
                    events.append(
                        f"{PROTOCOL_GRAPH[protocol]['name']} enters STRESSED state - contagion from {src}"
                    )
                    historical_observations.append(
                        f"{PROTOCOL_GRAPH[protocol]['name']} stress uptick aligns with early-stage contagion signatures from Terra/Celsius period."
                    )
            else:
                new_state[protocol]["status"] = "HEALTHY"

            calc_trace.append(
                {
                    "protocol": protocol,
                    "base_risk": round(prev_risk, 1),
                    "contagion_score": round(contagion_score, 2),
                    "risk_delta": round(new_risk - prev_risk, 2),
                    "tvl_impact": round(tvl_impact, 2),
                    "components": components,
                    "new_status": new_state[protocol]["status"],
                    "formula": (
                        f"risk={prev_risk:.1f}+({contagion_score:.2f}*0.4)->{new_risk:.1f}; "
                        f"tvl_pct-={tvl_impact:.2f}"
                    ),
                }
            )

        state = new_state
        total_tvl_at_risk = round(
            sum(
                PROTOCOL_GRAPH[p]["tvl"] * (1 - state[p]["tvl_remaining_pct"] / 100)
                for p in PROTOCOL_GRAPH
            ),
            2,
        )

        timeline.append(
            {
                "step": step,
                "time_label": f"T+{step * 2}h",
                "state": deepcopy(state),
                "events": events,
                "calc_trace": calc_trace,
                "historical_observations": sorted(set(historical_observations)),
                "total_tvl_at_risk": total_tvl_at_risk,
            }
        )

    return timeline


def get_contagion_presets() -> List[Dict[str, Any]]:
    return PRESET_SCENARIOS


def get_contagion_graph() -> Dict[str, Any]:
    return PROTOCOL_GRAPH


def get_formula_explainer() -> Dict[str, Any]:
    return FORMULA_EXPLAINER


def get_historical_trends() -> List[str]:
    return HISTORICAL_TRENDS
