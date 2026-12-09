"""Module 7: Groq-powered SmartShelf AI Assistant service.
Reads GROQ_API_KEY strictly from backend environment variables.
"""

import json
import sqlite3
from typing import Any, Dict

import httpx

from app.config import get_settings
from app.services.expiry_service import get_expiry_and_wastage
from app.services.mba_service import run_market_basket_analysis
from app.services.product_service import list_products

GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions"


def _build_live_context(conn: sqlite3.Connection, store_id: int) -> Dict[str, Any]:
    products = list_products(conn, store_id=store_id)
    low_stock = [
        {"name": p["name"], "stock": p["total_stock"], "reorder_level": p["reorder_level"]}
        for p in products
        if p["total_stock"] <= p["reorder_level"]
    ]
    expiry = get_expiry_and_wastage(conn, store_id=store_id, warning_days=3)
    near_expiry = [
        {
            "product": b["product_name"],
            "batch": b["batch_code"],
            "qty": b["quantity"],
            "days_left": b["days_until_expiry"],
            "suggested_discount_pct": b["suggested_discount_pct"],
        }
        for b in expiry["near_expiry_batches"][:6]
    ]
    mba = run_market_basket_analysis(
        conn, store_id=store_id, algorithm="fpgrowth", min_support=0.15, min_confidence=0.5
    )
    top_rules = [
        {
            "if": r["antecedents"],
            "then": r["consequents"],
            "confidence": r["confidence"],
            "lift": r["lift"],
        }
        for r in mba["rules"][:4]
    ]

    return {
        "total_products": len(products),
        "low_stock_items": low_stock[:6],
        "near_expiry_batches": near_expiry,
        "wastage_summary": expiry["summary"],
        "top_basket_rules": top_rules,
    }


def _fallback_response(message: str, ctx: Dict[str, Any]) -> str:
    low = ctx.get("low_stock_items", [])
    near = ctx.get("near_expiry_batches", [])
    wastage = ctx.get("wastage_summary", {})
    rules = ctx.get("top_basket_rules", [])

    lines = [
        "SmartShelf AI Assistant (Local Analytics Mode — configure GROQ_API_KEY in backend/.env for live Groq LLM responses):",
        f"• Catalog: {ctx.get('total_products', 0)} active products tracked.",
    ]
    if near:
        names = ", ".join(f"{b['product']} ({b['days_left']}d left, {b['suggested_discount_pct']}% off)" for b in near[:3])
        lines.append(f"• Urgent Expiry Focus: {names}.")
    if low:
        low_names = ", ".join(f"{i['name']} ({i['stock']}/{i['reorder_level']})" for i in low[:3])
        lines.append(f"• Reorder Needed: {low_names}.")
    if wastage:
        lines.append(
            f"• Estimated Wastage Exposure: ₹{wastage.get('projected_wastage_cost', 0):,.2f} cost "
            f"(₹{wastage.get('projected_wastage_retail', 0):,.2f} retail value)."
        )
    if rules:
        r = rules[0]
        lines.append(
            f"• Top Cross-Sell Rule: {', '.join(r['if'])} -> {', '.join(r['then'])} "
            f"(confidence {r['confidence']:.0%}, lift {r['lift']:.2f})."
        )
    lines.append(f"• Query received: \"{message.strip()}\"")
    return "\n".join(lines)


async def ask_assistant(
    conn: sqlite3.Connection,
    store_id: int,
    message: str,
    include_live_context: bool = True,
) -> Dict[str, Any]:
    settings = get_settings()
    context_snapshot = _build_live_context(conn, store_id=store_id) if include_live_context else {}

    if not settings.groq_api_key.strip():
        return {
            "reply": _fallback_response(message, context_snapshot),
            "provider": "local-fallback",
            "model": settings.groq_model,
            "used_fallback": True,
            "context_snapshot": context_snapshot,
        }

    system_prompt = (
        "You are SmartShelf AI, a practical grocery retail operations advisor for "
        "supermarkets and kirana stores in Vijayawada, Andhra Pradesh, India. "
        "Always use Indian Rupees (₹), Indian grocery units (kg, g, L, ml, Packet, Dozen), "
        "simple English, and clear actionable advice grounded in the live store telemetry JSON."
    )
    user_content = message.strip()
    if context_snapshot:
        user_content += f"\n\nLive Store Telemetry:\n{json.dumps(context_snapshot, indent=2)}"

    headers = {
        "Authorization": f"Bearer {settings.groq_api_key.strip()}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": settings.groq_model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_content},
        ],
        "temperature": 0.3,
        "max_tokens": 600,
    }

    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(GROQ_CHAT_URL, headers=headers, json=payload)
            resp.raise_for_status()
            data = resp.json()
            reply = data["choices"][0]["message"]["content"].strip()
            return {
                "reply": reply,
                "provider": "groq",
                "model": settings.groq_model,
                "used_fallback": False,
                "context_snapshot": context_snapshot,
            }
    except Exception as exc:
        fallback = _fallback_response(message, context_snapshot)
        return {
            "reply": f"{fallback}\n(Groq API unreachable: {type(exc).__name__})",
            "provider": "local-fallback",
            "model": settings.groq_model,
            "used_fallback": True,
            "context_snapshot": context_snapshot,
        }
