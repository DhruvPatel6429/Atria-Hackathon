from typing import Any, Dict

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from contagion_simulator import (
    get_formula_explainer,
    get_contagion_graph,
    get_contagion_presets,
    get_historical_trends,
    simulate_contagion,
)

router = APIRouter()


class ContagionRequest(BaseModel):
    origin_protocol: str
    shock_pct: float = Field(ge=0, le=100)
    steps: int = Field(default=6, ge=1, le=12)


@router.get("/contagion-simulate/presets")
async def contagion_presets() -> Dict[str, Any]:
    return {
        "presets": get_contagion_presets(),
        "protocol_graph": get_contagion_graph(),
        "formula_model": get_formula_explainer(),
        "historical_trends": get_historical_trends(),
    }


@router.post("/contagion-simulate")
async def run_contagion_simulation(payload: ContagionRequest) -> Dict[str, Any]:
    try:
        timeline = simulate_contagion(
            origin_protocol=payload.origin_protocol,
            initial_shock_pct=payload.shock_pct,
            steps=payload.steps,
        )

        final_state = timeline[-1]["state"] if timeline else {}
        affected = [
            p for p, s in final_state.items()
            if s.get("status") in {"STRESSED", "CRITICAL", "COLLAPSED"}
        ]

        return {
            "origin_protocol": payload.origin_protocol,
            "shock_pct": payload.shock_pct,
            "steps": payload.steps,
            "timeline": timeline,
            "protocol_graph": get_contagion_graph(),
            "formula_model": get_formula_explainer(),
            "historical_trends": get_historical_trends(),
            "summary": {
                "affected_protocols": len(affected),
                "total_protocols": len(final_state),
                "final_tvl_at_risk": timeline[-1]["total_tvl_at_risk"] if timeline else 0,
            },
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Contagion simulation failed: {e}")
