#!/usr/bin/env python3
"""Gemini-powered autonomous risk guardian agent loop."""

import asyncio
import json
import logging
import os
from datetime import datetime
from typing import Iterable

import google.generativeai as genai
from google.generativeai.types import FunctionDeclaration, Tool

try:
    from backend.services.risk_evaluator import evaluate_pool_risk
    from backend.chain_actions import execute_emergency_pause
    from backend.db_models.risk_history import RiskHistory
    from backend.db_models.agent_log import AgentCycleLog
except ImportError:
    from services.risk_evaluator import evaluate_pool_risk
    from chain_actions import execute_emergency_pause
    from db_models.risk_history import RiskHistory
    from db_models.agent_log import AgentCycleLog

genai.configure(api_key=os.getenv("GEMINI_API_KEY"))

get_all_protocol_risks_fn = FunctionDeclaration(
    name="get_all_protocol_risks",
    description=(
        "Fetch current risk scores for all monitored DeFi protocols. "
        "Always call this first at the start of a monitoring cycle "
        "to get a full overview before investigating specific protocols."
    ),
    parameters={
        "type": "object",
        "properties": {},
        "required": [],
    },
)

get_protocol_detail_fn = FunctionDeclaration(
    name="get_protocol_detail",
    description=(
        "Get detailed risk breakdown for a specific protocol including "
        "the top SHAP feature reasons explaining why risk is high or low. "
        "Call this for any protocol with risk_score above 55."
    ),
    parameters={
        "type": "object",
        "properties": {
            "pool_id": {
                "type": "string",
                "description": "The pool_id of the protocol to investigate",
            }
        },
        "required": ["pool_id"],
    },
)

get_risk_trend_fn = FunctionDeclaration(
    name="get_risk_trend",
    description=(
        "Get the last 12 risk score readings for a protocol to assess "
        "whether risk is rising, falling, or stable. Use this after "
        "get_protocol_detail to understand trajectory, not just "
        "current state."
    ),
    parameters={
        "type": "object",
        "properties": {
            "pool_id": {"type": "string"},
        },
        "required": ["pool_id"],
    },
)

get_active_alerts_fn = FunctionDeclaration(
    name="get_active_alerts",
    description=(
        "Fetch all active risk alerts across all protocols. "
        "Use this to identify which protocols already have "
        "acknowledged problems."
    ),
    parameters={
        "type": "object",
        "properties": {},
        "required": [],
    },
)

trigger_defense_action_fn = FunctionDeclaration(
    name="trigger_defense_action",
    description=(
        "Trigger an autonomous defense action for a protocol by "
        "submitting a real blockchain transaction to pause the pool. "
        "Only call this when: (1) risk_score is above 75 AND "
        "(2) risk trend from get_risk_trend confirms risk is RISING. "
        "Do not trigger for stable or falling risk even if score is high."
    ),
    parameters={
        "type": "object",
        "properties": {
            "pool_id": {"type": "string"},
            "reason": {
                "type": "string",
                "description": (
                    "Your specific reasoning: what signals you observed, "
                    "why you are confident this warrants a defense action."
                ),
            },
        },
        "required": ["pool_id", "reason"],
    },
)

AGENT_TOOL = Tool(
    function_declarations=[
        get_all_protocol_risks_fn,
        get_protocol_detail_fn,
        get_risk_trend_fn,
        get_active_alerts_fn,
        trigger_defense_action_fn,
    ]
)


SYSTEM_PROMPT = """You are VeriRisk's autonomous AI Risk Guardian.

Your job: monitor all DeFi protocols for financial risk and take
protective action when needed.

Your monitoring cycle (follow this order every time):
1. Call get_all_protocol_risks to get a full overview.
2. For every protocol with risk_score > 55, call get_protocol_detail.
3. For any HIGH risk protocol (risk_score > 65), call get_risk_trend
to confirm whether risk is rising or stable.
4. Call get_active_alerts to see what is already flagged.
5. If any protocol has risk_score > 75 AND trend is RISING,
call trigger_defense_action with a specific, factual reason.
6. End with a concise plain-English summary of what you found
and what actions you took (or why you chose not to act).

Rules:
- Be methodical. Investigate before acting.
- Never trigger defense on a STABLE or FALLING trend.
- Your final text response must be readable by a non-technical
DeFi operator. No jargon lists. Write in clear sentences.
- Do not call the same tool twice for the same pool_id."""


MODEL_CANDIDATES = [
    "gemini-1.5-pro",
    "models/gemini-1.5-pro",
    "gemini-1.5-flash",
    "models/gemini-1.5-flash",
    "gemini-1.5-flash-latest",
    "models/gemini-1.5-flash-latest",
    "gemini-2.0-flash",
    "models/gemini-2.0-flash",
]


class AgentConfigError(RuntimeError):
    """Raised when Gemini API configuration is invalid or unavailable."""


def validate_gemini_access() -> None:
    """Validate API key and Gemini API accessibility before starting a cycle."""
    try:
        list(genai.list_models())
    except Exception as exc:
        msg = str(exc)
        lower = msg.lower()
        if "reported as leaked" in lower or ("403" in lower and "api key" in lower):
            raise AgentConfigError(
                "GEMINI_API_KEY is invalid or has been disabled as leaked. "
                "Generate a new API key and update backend/.env."
            ) from exc
        raise AgentConfigError(f"Unable to access Gemini API: {msg}") from exc


def _select_model_name(preferred: Iterable[str] = MODEL_CANDIDATES) -> str:
    """Pick the first available Gemini model that supports generateContent."""
    try:
        available = list(genai.list_models())
    except Exception as exc:
        raise AgentConfigError(f"Unable to list Gemini models: {exc}") from exc

    available_names = {
        model.name
        for model in available
        if "generateContent" in getattr(model, "supported_generation_methods", [])
    }

    for candidate in preferred:
        if candidate in available_names:
            return candidate
        prefixed = candidate if candidate.startswith("models/") else f"models/{candidate}"
        if prefixed in available_names:
            return prefixed

    if available_names:
        return sorted(available_names)[0]

    raise AgentConfigError("No Gemini models with generateContent support are available for this API key.")


def execute_tool(tool_name: str, tool_input: dict, db) -> str:
    """Routes Gemini function calls to actual implementations."""
    try:
        if tool_name == "get_all_protocol_risks":
            records = db.query(RiskHistory).order_by(RiskHistory.timestamp.desc()).limit(100).all()
            seen = {}
            for record in records:
                if record.pool_id not in seen:
                    seen[record.pool_id] = {
                        "pool_id": record.pool_id,
                        "risk_score": round(record.risk_score, 1),
                        "timestamp": record.timestamp.isoformat(),
                    }
            return json.dumps(list(seen.values()))

        if tool_name == "get_protocol_detail":
            pool_id = tool_input["pool_id"]
            result = evaluate_pool_risk(pool_id, db)
            if result is None:
                return json.dumps({"error": f"No data found for {pool_id}"})
            return json.dumps(result, default=str)

        if tool_name == "get_risk_trend":
            pool_id = tool_input["pool_id"]
            records = (
                db.query(RiskHistory)
                .filter(RiskHistory.pool_id == pool_id)
                .order_by(RiskHistory.timestamp.desc())
                .limit(12)
                .all()
            )
            records = list(reversed(records))
            trend_data = [
                {
                    "risk_score": round(record.risk_score, 1),
                    "timestamp": record.timestamp.isoformat(),
                }
                for record in records
            ]
            if len(trend_data) >= 2:
                half = len(trend_data) // 2
                first_avg = sum(item["risk_score"] for item in trend_data[:half]) / max(1, half)
                second_avg = sum(item["risk_score"] for item in trend_data[half:]) / max(1, len(trend_data) - half)
                direction = (
                    "RISING"
                    if second_avg > first_avg + 3
                    else "FALLING"
                    if second_avg < first_avg - 3
                    else "STABLE"
                )
            else:
                direction = "UNKNOWN"
            return json.dumps(
                {
                    "pool_id": pool_id,
                    "trend_direction": direction,
                    "readings": trend_data,
                }
            )

        if tool_name == "get_active_alerts":
            from db_models.alert import Alert

            alerts = (
                db.query(Alert)
                .filter(Alert.status == "active")
                .order_by(Alert.created_at.desc())
                .limit(20)
                .all()
            )
            return json.dumps(
                [
                    {
                        "pool_id": alert.pool_id,
                        "severity": getattr(alert, "severity", alert.risk_level),
                        "message": alert.message,
                        "created_at": alert.created_at.isoformat(),
                    }
                    for alert in alerts
                ],
                default=str,
            )

        if tool_name == "trigger_defense_action":
            pool_id = tool_input["pool_id"]
            reason = tool_input["reason"]
            result = execute_emergency_pause(pool_id)
            return json.dumps(
                {
                    "pool_id": pool_id,
                    "reason_given": reason,
                    "tx_hash": result.get("tx_hash", ""),
                    "explorer_url": result.get("explorer_url", ""),
                    "success": result.get("success", False),
                }
            )

        return json.dumps({"error": f"Unknown tool: {tool_name}"})
    except Exception as exc:
        logging.error("[Agent] Tool %s failed: %s", tool_name, exc)
        return json.dumps({"error": str(exc)})


async def run_agent_cycle(session_id: str, event_queue: asyncio.Queue, db) -> dict:
    """Runs one full Gemini-powered agent monitoring cycle."""
    validate_gemini_access()
    selected_model = _select_model_name()
    logging.info("[Agent] Using Gemini model: %s", selected_model)

    model = genai.GenerativeModel(
        model_name=selected_model,
        tools=[AGENT_TOOL],
        system_instruction=SYSTEM_PROMPT,
    )

    chat = model.start_chat(history=[])

    actions_taken = []
    pools_investigated = []
    total_tokens = 0
    iteration = 0
    max_iterations = 20
    final_text = ""

    async def emit(event: dict):
        event["session_id"] = session_id
        event["timestamp"] = datetime.utcnow().isoformat()
        await event_queue.put(json.dumps(event))

    await emit({"type": "cycle_start", "message": "Agent monitoring cycle started"})

    initial_message = (
        "Begin monitoring cycle. "
        f"Current UTC time: {datetime.utcnow().isoformat()}. "
        "Analyze all protocols and take appropriate protective action."
    )

    response = chat.send_message(initial_message)
    usage = getattr(response, "usage_metadata", None)
    total_tokens += int(getattr(usage, "total_token_count", 0) or 0)

    while iteration < max_iterations:
        iteration += 1
        function_calls_in_response = []

        candidates = getattr(response, "candidates", None) or []
        if not candidates:
            break

        parts = getattr(candidates[0].content, "parts", None) or []
        for part in parts:
            if hasattr(part, "text") and part.text:
                final_text = part.text
                await emit({"type": "thought", "content": part.text})
            elif hasattr(part, "function_call") and getattr(part.function_call, "name", None):
                fn = part.function_call
                fn_name = fn.name
                fn_args = dict(fn.args) if fn.args else {}

                await emit({
                    "type": "tool_call",
                    "tool": fn_name,
                    "input": fn_args,
                })

                if "pool_id" in fn_args:
                    pid = fn_args["pool_id"]
                    if pid not in pools_investigated:
                        pools_investigated.append(pid)

                function_calls_in_response.append((fn_name, fn_args))

        if not function_calls_in_response:
            break

        tool_response_parts = []
        for fn_name, fn_args in function_calls_in_response:
            result_str = execute_tool(fn_name, fn_args, db)

            await emit(
                {
                    "type": "tool_result",
                    "tool": fn_name,
                    "result_preview": result_str[:300] + "..." if len(result_str) > 300 else result_str,
                }
            )

            if fn_name == "trigger_defense_action":
                result_dict = json.loads(result_str)
                actions_taken.append(
                    {
                        "pool_id": fn_args.get("pool_id"),
                        "reason": fn_args.get("reason"),
                        "tx_hash": result_dict.get("tx_hash", ""),
                        "success": result_dict.get("success", False),
                    }
                )

            tool_response_parts.append(
                genai.protos.Part(
                    function_response=genai.protos.FunctionResponse(
                        name=fn_name,
                        response={"result": result_str},
                    )
                )
            )

        response = chat.send_message(tool_response_parts)
        usage = getattr(response, "usage_metadata", None)
        total_tokens += int(getattr(usage, "total_token_count", 0) or 0)

    log_entry = db.query(AgentCycleLog).filter(AgentCycleLog.session_id == session_id).first()
    if log_entry is None:
        log_entry = AgentCycleLog(session_id=session_id, started_at=datetime.utcnow())
        db.add(log_entry)

    log_entry.completed_at = datetime.utcnow()
    log_entry.final_summary = final_text
    log_entry.actions_taken = json.dumps(actions_taken)
    log_entry.pools_investigated = json.dumps(pools_investigated)
    log_entry.iterations = iteration
    log_entry.total_tokens_used = total_tokens
    log_entry.status = "completed"
    db.commit()

    summary = {
        "session_id": session_id,
        "final_summary": final_text,
        "actions_taken": actions_taken,
        "pools_investigated": pools_investigated,
        "iterations": iteration,
        "total_tokens_used": total_tokens,
        "status": "completed",
    }

    await emit({"type": "cycle_complete", "summary": summary})
    await event_queue.put("__DONE__")
    return summary
