#!/usr/bin/env python3
"""AI-powered risk narrative generator for VeriRisk"""

import os
import json
import asyncio
from datetime import datetime, timedelta
from typing import Dict, Any, Optional
from google import genai
from google.genai import types

# Cache for generated narratives (5 minutes per pool)
narrative_cache: Dict[str, Dict[str, Any]] = {}

class NarrativeGenerator:
    def __init__(self):
        self.client = None
        self._auth_disabled = False

        api_key = os.getenv('GEMINI_API_KEY', '').strip()
        # Gemini keys usually begin with "AIza". If missing/invalid, stay in template mode.
        if api_key and api_key.startswith('AIza'):
            self.client = genai.Client(api_key=api_key)
        elif api_key:
            print("Gemini API key format is invalid. Using template narratives.")
    
    def _get_cache_key(self, pool_id: str) -> str:
        return f"narrative_{pool_id}"
    
    def _is_cache_valid(self, cache_data: Dict[str, Any]) -> bool:
        """Check if cached narrative is still valid (less than 5 minutes old)"""
        if not cache_data:
            return False
        
        generated_at = cache_data.get('generated_at')
        if not generated_at:
            return False
        
        try:
            generated_time = datetime.fromisoformat(generated_at.replace('Z', '+00:00'))
            return datetime.utcnow() - generated_time < timedelta(minutes=5)
        except (ValueError, TypeError):
            return False
    
    def _generate_template_narrative(self, pool_id: str, risk_score: float, risk_level: str,
                                     tvl: float, tvl_change_6h: float, reserve_imbalance: float,
                                     shap_values: Optional[list] = None) -> str:
        """Generate a template-based narrative when API is unavailable"""

        # Many model features are stored as ratios (e.g., -0.12 == -12%). Normalize to percentage.
        tvl_change_pct = tvl_change_6h * 100 if abs(tvl_change_6h) <= 1.5 else tvl_change_6h
        
        # Determine risk severity language
        if risk_level == 'HIGH':
            severity_words = ['critical', 'severe', 'dangerous', 'elevated']
            action_words = ['immediate attention', 'urgent intervention', 'prompt action required']
        elif risk_level == 'MEDIUM':
            severity_words = ['concerning', 'moderate', 'elevated', 'notable']
            action_words = ['close monitoring', 'careful consideration', 'enhanced vigilance']
        else:
            severity_words = ['stable', 'normal', 'acceptable', 'managed']
            action_words = ['routine monitoring', 'continued observation', 'standard operation']
        
        # Generate narrative based on TVL change
        tvl_change_desc = ""
        if tvl_change_pct < -20:
            tvl_change_desc = f"experiencing severe capital flight of {abs(tvl_change_pct):.1f}% in the last 6 hours"
        elif tvl_change_pct < -10:
            tvl_change_desc = f"notable TVL decline of {abs(tvl_change_pct):.1f}% over 6 hours"
        elif tvl_change_pct < -5:
            tvl_change_desc = f"moderate TVL outflow of {abs(tvl_change_pct):.1f}% in 6 hours"
        else:
            tvl_change_desc = f"stable TVL with minimal change of {tvl_change_pct:.1f}%"

        drivers_text = ""
        if shap_values:
            top_features = [
                s.get('feature') for s in shap_values
                if isinstance(s, dict) and s.get('feature') and s.get('feature') != 'error'
            ][:2]
            if top_features:
                drivers_text = f"Primary model drivers for this pool are {', '.join(top_features)}."
        
        # Generate reserve imbalance description
        if reserve_imbalance > 0.7:
            reserve_desc = f"severe reserve imbalance of {reserve_imbalance:.1%}, indicating potential liquidity crisis"
        elif reserve_imbalance > 0.5:
            reserve_desc = f"concerning reserve imbalance of {reserve_imbalance:.1%}, requiring monitoring"
        elif reserve_imbalance > 0.3:
            reserve_desc = f"moderate reserve imbalance of {reserve_imbalance:.1%}, needs attention"
        else:
            reserve_desc = f"healthy reserve balance of {reserve_imbalance:.1%}, within acceptable parameters"
        
        # Construct narrative
        narrative = f"""Risk Assessment for {pool_id}

Current risk score of {risk_score:.1f}/100 places this protocol in the {risk_level.lower()} risk category, requiring {severity_words[0]} attention.

Liquidity Analysis: The protocol's Total Value Locked (TVL) of ${tvl:,.0f} is {tvl_change_desc}. This capital movement suggests {severity_words[1]} market conditions that could impact protocol stability.

Reserve Health: Reserve analysis reveals {reserve_desc}. Proper reserve management is essential for maintaining user confidence and preventing bank runs during stress periods.

    {drivers_text}

Recommendation: Implement {action_words[0]} of the protocol's liquidity parameters and consider temporary risk mitigation measures if TVL outflows continue. Enhanced monitoring of reserve ratios is advised to detect early warning signals.

This assessment is based on real-time data analysis and should be updated as market conditions evolve."""
        
        return narrative
    
    async def generate_risk_narrative(self, pool_id: str, risk_score: float, risk_level: str,
                                shap_values: list, tvl: float, tvl_change_6h: float, 
                                reserve_imbalance: float) -> Dict[str, Any]:
        """Generate AI-powered risk narrative using Gemini API"""
        
        # Check cache first
        cache_key = self._get_cache_key(pool_id)
        if cache_key in narrative_cache and self._is_cache_valid(narrative_cache[cache_key]):
            print(f"Returning cached narrative for {pool_id}")
            return {
                'narrative': narrative_cache[cache_key]['narrative'],
                'generated_at': narrative_cache[cache_key]['generated_at'],
                'method': 'cache'
            }
        
        if not self.client:
            print("Gemini API key not available, using template")
            narrative = self._generate_template_narrative(
                pool_id, risk_score, risk_level, tvl, tvl_change_6h, reserve_imbalance, shap_values
            )
            return {
                'narrative': narrative,
                'generated_at': datetime.utcnow().isoformat(),
                'method': 'template'
            }
        
        # Extract key SHAP features for the prompt
        key_features = {}
        for feature in shap_values:
            if isinstance(feature, dict):
                key_features[feature.get('feature', 'unknown')] = {
                    'impact': feature.get('impact', 0),
                    'direction': feature.get('direction', 'unknown'),
                    'explanation': feature.get('plain_english', 'No explanation available')
                }
        
        # Prepare prompt for Gemini
        system_prompt = """You are a DeFi risk analyst. Generate a concise professional risk assessment. Be specific, use the exact numbers provided, reference historical DeFi exploits when patterns match. Never use the word 'significant'. End with one concrete recommended action."""
        
        user_prompt = f"""Generate a risk assessment narrative for {pool_id} with these exact metrics:

RISK SCORE: {risk_score:.1f}/100 (RISK LEVEL: {risk_level})
TVL: ${tvl:,.0f}
TVL CHANGE (6H): {tvl_change_6h:+.1f}%
RESERVE IMBALALANCE: {reserve_imbalance:.1%}

TOP SHAP FEATURES:
{json.dumps(key_features, indent=2)}

Historical Context: Reference relevant DeFi exploits (Terra/Luna, Celsius, FTX, Three Arrows Capital) when risk patterns match specific thresholds.

Requirements:
- Maximum 3 sentences
- Be specific with exact numbers
- Reference historical exploits when patterns match
- Never use the word 'significant'
- End with one concrete recommended action
- Professional tone suitable for DeFi risk management"""
        
        try:
            full_prompt = f"{system_prompt}\n\n{user_prompt}"

            # google-generativeai SDK is sync, run it in a thread to keep endpoint async-friendly.
            def _generate():
                return self.client.models.generate_content(
                    model='gemini-1.5-flash',
                    contents=full_prompt,
                    config=types.GenerateContentConfig(
                        temperature=0.3,
                        max_output_tokens=450,
                    ),
                )

            response = await asyncio.to_thread(_generate)

            # Extract text response safely.
            narrative_text = (getattr(response, 'text', None) or '').strip()
            if not narrative_text:
                narrative_text = "Unable to generate narrative"
            
            # Cache the result
            narrative_cache[cache_key] = {
                'narrative': narrative_text,
                'generated_at': datetime.utcnow().isoformat()
            }
            
            print(f"Generated AI narrative for {pool_id}")
            
            return {
                'narrative': narrative_text,
                'generated_at': datetime.utcnow().isoformat(),
                'method': 'ai'
            }
            
        except Exception as e:
            print(f"Error generating narrative for {pool_id}: {e}")
            error_text = str(e).lower()
            if (
                "401" in error_text
                or "429" in error_text
                or "unauthorized" in error_text
                or "quota" in error_text
                or "rate_limit" in error_text
                or "api key" in error_text
                or "permission" in error_text
            ):
                # Avoid repeated failing calls after the first auth failure.
                self.client = None
                self._auth_disabled = True
                print("Disabling Gemini narrative generation due to API failure. Falling back to template mode.")
            # Return template narrative as fallback
            narrative = self._generate_template_narrative(
                pool_id, risk_score, risk_level, tvl, tvl_change_6h, reserve_imbalance, shap_values
            )
            return {
                'narrative': narrative,
                'generated_at': datetime.utcnow().isoformat(),
                'method': 'template'
            }

# Global instance
narrative_generator = NarrativeGenerator()
