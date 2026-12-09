"""Module 4B: Expiry-Based Recipe Combo Optimization & Profit Analysis service.
Completely independent from Market Basket Analysis (FP-Growth / Apriori).
"""

from datetime import date
import json
import math
import sqlite3
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException, status

from app.config import ist_today
from app.schemas import ComboUpdateRequest
from app.services.recipe_service import list_recipes


def _clean_combo_title(recipe_name: str, suffix: str) -> str:
    base = recipe_name.strip()
    if base.lower().endswith(" combo"):
        base = base[:-6].strip()
    return f"{base} {suffix}"


def _load_sales_velocity(conn: sqlite3.Connection, store_id: int) -> Dict[int, float]:
    """Estimate daily sales velocity per product from historical transactions and batch depletion."""
    today = ist_today()
    tx_rows = conn.execute(
        "SELECT items_json FROM transactions WHERE store_id = ?",
        (store_id,),
    ).fetchall()
    tx_counts: Dict[int, int] = {}
    for row in tx_rows:
        try:
            ids = json.loads(row["items_json"])
        except Exception:
            ids = []
        for pid in set(ids):
            tx_counts[pid] = tx_counts.get(pid, 0) + 1

    total_tx = max(1, len(tx_rows))
    batch_rows = conn.execute(
        "SELECT product_id, quantity, initial_quantity, arrival_date FROM batches WHERE store_id = ?",
        (store_id,),
    ).fetchall()

    consumed_by_pid: Dict[int, List[float]] = {}
    for b in batch_rows:
        consumed = max(0, int(b["initial_quantity"]) - int(b["quantity"]))
        arr = date.fromisoformat(b["arrival_date"])
        days_on_shelf = max(1, (today - arr).days)
        consumed_by_pid.setdefault(b["product_id"], []).append(consumed / days_on_shelf)

    velocities: Dict[int, float] = {}
    all_pids = set(tx_counts.keys()) | set(consumed_by_pid.keys())
    for pid in all_pids:
        batch_vel = (
            sum(consumed_by_pid[pid]) / len(consumed_by_pid[pid])
            if pid in consumed_by_pid
            else 0.0
        )
        tx_share_vel = (tx_counts.get(pid, 0) / total_tx) * 2.5
        # Conservative baseline ensures slow movers still have realistic non-zero movement
        velocities[pid] = round(max(batch_vel, tx_share_vel, 0.25), 2)
    return velocities


def _load_non_expired_batches_by_product(
    conn: sqlite3.Connection,
    store_id: int,
    velocities: Dict[int, float],
    window_days: int,
) -> Tuple[Dict[int, List[Dict[str, Any]]], List[Dict[str, Any]]]:
    """Return non-expired active batches grouped by product_id and a list of expiry-risk batches."""
    today = ist_today()
    rows = conn.execute(
        """
        SELECT
            b.*,
            p.name AS product_name,
            p.sku AS product_sku,
            p.category AS category,
            p.unit AS product_unit,
            p.unit_price AS unit_price,
            p.cost_price AS product_cost_price
        FROM batches b
        JOIN products p ON p.id = b.product_id AND p.store_id = b.store_id
        WHERE b.store_id = ? AND b.quantity > 0
        ORDER BY b.expiry_date ASC, b.id ASC
        """,
        (store_id,),
    ).fetchall()

    by_product: Dict[int, List[Dict[str, Any]]] = {}
    at_risk_batches: List[Dict[str, Any]] = []

    for row in rows:
        item = dict(row)
        exp_date = date.fromisoformat(item["expiry_date"])
        days_left = (exp_date - today).days
        # Strictly exclude expired products
        if days_left < 0:
            continue

        pid = item["product_id"]
        unit_cost = float(item["cost_per_unit"] or item["product_cost_price"] or 0.0)
        unit_price = float(item["unit_price"] or 0.0)
        daily_rate = velocities.get(pid, 0.25)
        horizon_days = max(0.5, days_left + 0.5)
        expected_normal_sold = min(float(item["quantity"]), daily_rate * horizon_days)
        expected_unsold_qty = round(max(0.0, float(item["quantity"]) - expected_normal_sold), 2)
        is_at_risk = days_left <= window_days

        enriched = {
            **item,
            "days_until_expiry": days_left,
            "unit_cost": unit_cost,
            "unit_price": unit_price,
            "daily_sales_rate": daily_rate,
            "expected_normal_sold": round(expected_normal_sold, 2),
            "expected_unsold_qty": expected_unsold_qty,
            "is_expiry_risk": is_at_risk,
        }
        by_product.setdefault(pid, []).append(enriched)
        if is_at_risk:
            at_risk_batches.append(enriched)

    return by_product, at_risk_batches


def _pick_best_batch_for_ingredient(
    ing: Dict[str, Any],
    batches_by_product: Dict[int, List[Dict[str, Any]]],
    prefer_risk: bool = True,
) -> Optional[Dict[str, Any]]:
    """Select the safest eligible non-expired batch for a recipe ingredient or approved alternative."""
    req_qty = float(ing["quantity_required"])
    candidate_pids = [ing["product_id"]] + list(ing.get("alternative_product_ids") or [])

    for idx, pid in enumerate(candidate_pids):
        batches = [b for b in batches_by_product.get(pid, []) if b["quantity"] >= req_qty]
        if not batches:
            continue

        risk_batches = [b for b in batches if b["is_expiry_risk"]]
        healthy_batches = [b for b in batches if not b["is_expiry_risk"]]

        chosen: Dict[str, Any]
        if prefer_risk and risk_batches:
            # Earliest non-expired risk batch (FEFO rescue)
            chosen = risk_batches[0]
        elif healthy_batches:
            # Prefer healthy companion batches that won't create new expiry pressure
            chosen = healthy_batches[0]
        else:
            # Only near-expiry stock exists for this companion; include only if safe (>0 days or usable)
            chosen = risk_batches[0]

        return {
            "product_id": pid,
            "product_name": chosen["product_name"],
            "product_sku": chosen["product_sku"],
            "batch_id": chosen["id"],
            "batch_code": chosen["batch_code"],
            "quantity": req_qty,
            "unit": ing["unit"],
            "batch_available_qty": chosen["quantity"],
            "expiry_date": chosen["expiry_date"],
            "days_until_expiry": chosen["days_until_expiry"],
            "is_expiry_risk": chosen["is_expiry_risk"],
            "unit_cost": chosen["unit_cost"],
            "unit_price": chosen["unit_price"],
            "daily_sales_rate": chosen["daily_sales_rate"],
            "is_optional": bool(ing["is_optional"]),
            "is_alternative_used": idx > 0,
            "replaced_product_id": ing["product_id"] if idx > 0 else None,
        }

    return None


def _optimize_combo_economics(
    recipe: Dict[str, Any],
    combo_name: str,
    variant_type: str,
    items: List[Dict[str, Any]],
    window_days: int,
) -> Optional[Dict[str, Any]]:
    """Evaluate Scenario A vs Scenario B and select the optimal discount & pricing."""
    risk_items = [i for i in items if i["is_expiry_risk"]]
    if not risk_items or len(items) < 2:
        return None

    total_cost = round(sum(i["quantity"] * i["unit_cost"] for i in items), 2)
    normal_price = round(sum(i["quantity"] * i["unit_price"] for i in items), 2)
    if normal_price <= 0 or total_cost <= 0 or normal_price <= total_cost:
        return None

    # Maximum complete combos feasible given current batch stock
    max_possible_combos = min(
        max(0, int(math.floor(i["batch_available_qty"] / i["quantity"])))
        for i in items
    )
    if max_possible_combos < 1:
        return None

    # Cap forecast horizon at earliest expiry-risk batch
    min_risk_days = min(i["days_until_expiry"] for i in risk_items)
    earliest_expiry_date = min(i["expiry_date"] for i in items)
    horizon_days = max(0.5, min_risk_days + 0.5)

    # Number of at-risk combo sets to evaluate (bounded by risk batch stock)
    max_risk_sets = min(
        max(1, int(math.floor(i["batch_available_qty"] / i["quantity"])))
        for i in risk_items
    )
    target_combos = max(1, min(max_possible_combos, max_risk_sets, 15))

    # Scenario A: Sell each product separately at normal price within remaining window
    baseline_profit = 0.0
    baseline_expiry_loss = 0.0
    total_expected_unsold_units = 0.0
    for i in items:
        volume_units = target_combos * i["quantity"]
        norm_sold = min(volume_units, i["daily_sales_rate"] * horizon_days)
        unit_margin = i["unit_price"] - i["unit_cost"]
        if i["is_expiry_risk"]:
            unsold_risk = max(0.0, volume_units - norm_sold)
            total_expected_unsold_units += unsold_risk
            risk_loss = unsold_risk * i["unit_cost"]
            baseline_expiry_loss += risk_loss
            baseline_profit += norm_sold * unit_margin - risk_loss
        else:
            # Healthy stock doesn't expire in the risk window; baseline earns normal margin on normal demand
            baseline_profit += norm_sold * unit_margin

    # If no expiry loss is at stake, no discount combo is needed
    if baseline_expiry_loss <= 0.01:
        return None

    # Base combo demand probability from readiness, velocity, and risk urgency
    avg_velocity = sum(i["daily_sales_rate"] for i in items) / len(items)
    urgency_bonus = max(0.0, (window_days - min_risk_days) / max(1, window_days)) * 0.12
    base_prob = min(0.68, max(0.32, 0.30 + min(0.25, avg_velocity * 0.05) + urgency_bonus))

    gross_margin_pct = (normal_price - total_cost) / normal_price
    # Candidate discount percentages bounded by margin health and expiry urgency
    max_safe_discount = min(0.35, max(0.06, gross_margin_pct * 0.85))
    candidate_discounts = [
        d for d in (0.05, 0.08, 0.10, 0.12, 0.15, 0.18, 0.20, 0.25, 0.30, 0.35)
        if d <= max_safe_discount + 1e-6
    ]
    if not candidate_discounts:
        candidate_discounts = [round(max(0.03, gross_margin_pct * 0.5), 4)]

    best_eval: Optional[Dict[str, Any]] = None
    for d in candidate_discounts:
        combo_price = round(normal_price * (1.0 - d), 2)
        combo_profit_unit = round(combo_price - total_cost, 2)
        if combo_profit_unit <= 0:
            continue

        # Demand elasticity: meaningful discount + recipe convenience increases probability of sale before expiry
        combo_sales_prob = min(0.95, round(base_prob + d * 1.45, 4))
        expected_combos_sold = target_combos * combo_sales_prob

        # Unsold expiry-risk cost remaining in Scenario B
        remaining_risk_loss = 0.0
        for i in risk_items:
            unsold_after_combo = max(0.0, (target_combos - expected_combos_sold) * i["quantity"])
            remaining_risk_loss += unsold_after_combo * i["unit_cost"]

        combo_expected_profit = expected_combos_sold * combo_profit_unit - remaining_risk_loss
        financial_benefit = combo_expected_profit - baseline_profit
        loss_avoided = max(0.0, baseline_expiry_loss - remaining_risk_loss)

        if best_eval is None or financial_benefit > best_eval["expected_financial_benefit"]:
            discount_amount = round(normal_price - combo_price, 2)
            discount_pct = round((discount_amount / normal_price) * 100, 2)
            best_eval = {
                "suggested_combo_price": combo_price,
                "discount_amount": discount_amount,
                "discount_pct": discount_pct,
                "expected_profit": round(combo_profit_unit, 2),
                "expected_expiry_loss_avoided": round(loss_avoided, 2),
                "baseline_expected_profit": round(baseline_profit, 2),
                "combo_expected_profit": round(combo_expected_profit, 2),
                "expected_financial_benefit": round(financial_benefit, 2),
                "expected_sales_probability": combo_sales_prob,
                "expected_unsold_qty": round(total_expected_unsold_units, 2),
                "estimated_sellable_combos": target_combos,
                "remaining_risk_loss": round(remaining_risk_loss, 2),
                "baseline_expiry_loss": round(baseline_expiry_loss, 2),
            }

    if best_eval is None:
        return None

    # Prioritization score: expiry loss avoided + financial benefit + risk item count + recipe compatibility + sell probability
    readiness = float(recipe.get("readiness_pct", 100.0))
    priority_score = round(
        best_eval["expected_expiry_loss_avoided"] * 1.5
        + max(0.0, best_eval["expected_financial_benefit"]) * 1.2
        + len(risk_items) * 25.0
        + readiness * 0.25
        + best_eval["expected_sales_probability"] * 20.0,
        2,
    )

    risk_phrases = []
    for ri in risk_items:
        when = (
            "expires today"
            if ri["days_until_expiry"] == 0
            else "expires tomorrow"
            if ri["days_until_expiry"] == 1
            else f"expires in {ri['days_until_expiry']} days"
        )
        risk_phrases.append(f"{ri['product_name']} {when}")
    joined_risks = " and ".join(risk_phrases[:3])
    reason = (
        f"{joined_risks}. "
        f"{'All are' if len(risk_phrases) > 1 else 'It is an'} ingredient{'s' if len(risk_phrases) > 1 else ''} "
        f"in {recipe['name']}. Based on available stock ({target_combos} feasible combo set(s)) and "
        f"historical demand ({best_eval['expected_sales_probability']:.0%} sell-through probability), "
        f"the {combo_name} at {best_eval['discount_pct']:.1f}% off avoids ₹{best_eval['expected_expiry_loss_avoided']:,.2f} "
        f"in expiry loss and improves net financial outcome by ₹{best_eval['expected_financial_benefit']:,.2f}."
    )

    is_recommended = (
        best_eval["expected_financial_benefit"] > 0
        and best_eval["expected_profit"] > 0
        and best_eval["expected_expiry_loss_avoided"] > 0
    )

    combo_pids = sorted(i["product_id"] for i in items)
    combo_key = f"rec-{recipe['id']}-{variant_type}-{'-'.join(map(str, combo_pids))}"

    return {
        "combo_key": combo_key,
        "recipe_id": recipe["id"],
        "recipe_name": recipe["name"],
        "combo_name": combo_name,
        "variant_type": variant_type,
        "items": items,
        "total_cost": total_cost,
        "normal_selling_price": normal_price,
        **best_eval,
        "expiry_risk_count": len(risk_items),
        "priority_score": priority_score,
        "recommendation_reason": reason,
        "is_recommended": is_recommended,
        "earliest_expiry_date": earliest_expiry_date,
        "analysis": {
            "window_days": window_days,
            "min_risk_days": min_risk_days,
            "recipe_readiness_pct": readiness,
            "scenario_a_separate_profit": best_eval["baseline_expected_profit"],
            "scenario_a_expiry_loss": best_eval["baseline_expiry_loss"],
            "scenario_b_combo_profit": best_eval["combo_expected_profit"],
            "scenario_b_remaining_loss": best_eval["remaining_risk_loss"],
            "net_financial_benefit": best_eval["expected_financial_benefit"],
        },
    }


def _sync_expired_combos(conn: sqlite3.Connection, store_id: int) -> None:
    """Mark any stored combo as expired if its earliest expiry date has passed or batches depleted."""
    today_iso = ist_today().isoformat()
    rows = conn.execute(
        "SELECT id, items_json, earliest_expiry_date, status FROM recipe_combos WHERE store_id = ? AND status != 'expired'",
        (store_id,),
    ).fetchall()
    batch_rows = {
        r["id"]: dict(r)
        for r in conn.execute(
            "SELECT id, quantity, expiry_date FROM batches WHERE store_id = ?",
            (store_id,),
        ).fetchall()
    }
    for row in rows:
        mark_expired = False
        if row["earliest_expiry_date"] and row["earliest_expiry_date"] < today_iso:
            mark_expired = True
        else:
            try:
                items = json.loads(row["items_json"])
            except Exception:
                items = []
            for item in items:
                b = batch_rows.get(item.get("batch_id"))
                if not b or b["quantity"] < item.get("quantity", 1) or b["expiry_date"] < today_iso:
                    mark_expired = True
                    break
        if mark_expired:
            conn.execute(
                "UPDATE recipe_combos SET status = 'expired', updated_at = datetime('now') WHERE id = ? AND store_id = ?",
                (row["id"], store_id),
            )


def _row_to_combo_dict(row: sqlite3.Row, recipe_names: Dict[int, str]) -> Dict[str, Any]:
    d = dict(row)
    items = json.loads(d.pop("items_json") or "[]")
    analysis = json.loads(d.pop("analysis_json") or "{}")
    effective_price = (
        float(d["custom_combo_price"])
        if d.get("custom_combo_price") is not None
        else float(d["suggested_combo_price"])
    )
    return {
        **d,
        "recipe_name": recipe_names.get(d["recipe_id"], d["combo_name"]),
        "effective_combo_price": effective_price,
        "items": items,
        "analysis": analysis,
    }


def generate_and_persist_combos(
    conn: sqlite3.Connection,
    store_id: int,
    window_days: int = 3,
) -> Dict[str, Any]:
    """Run full expiry-based recipe combo optimization and persist ranked candidates."""
    _sync_expired_combos(conn, store_id=store_id)
    velocities = _load_sales_velocity(conn, store_id=store_id)
    batches_by_product, at_risk_batches = _load_non_expired_batches_by_product(
        conn, store_id=store_id, velocities=velocities, window_days=window_days
    )
    recipes = list_recipes(conn, store_id=store_id)

    candidates: List[Dict[str, Any]] = []
    seen_product_sets = set()

    for rec in recipes:
        resolved_all: List[Dict[str, Any]] = []
        missing_required = False
        for ing in rec["ingredients"]:
            picked = _pick_best_batch_for_ingredient(ing, batches_by_product, prefer_risk=True)
            if not picked:
                if not ing["is_optional"]:
                    missing_required = True
                    break
                continue
            resolved_all.append(picked)

        if missing_required or len(resolved_all) < 2:
            continue
        if not any(i["is_expiry_risk"] for i in resolved_all):
            continue

        # Exclude optional ingredients that hurt profitability (cost >= selling price)
        profitable_all = [
            i for i in resolved_all
            if (not i["is_optional"]) or (i["unit_price"] > i["unit_cost"])
        ]
        if len(profitable_all) < 2 or not any(i["is_expiry_risk"] for i in profitable_all):
            continue

        full_pids = (rec["id"], tuple(sorted(i["product_id"] for i in profitable_all)))
        if full_pids not in seen_product_sets:
            seen_product_sets.add(full_pids)
            cand_full = _optimize_combo_economics(
                recipe=rec,
                combo_name=_clean_combo_title(rec["name"], "Preparation Combo"),
                variant_type="full_recipe",
                items=profitable_all,
                window_days=window_days,
            )
            if cand_full:
                candidates.append(cand_full)

        # Second candidate: Focused rescue essentials (risk items + top healthy/margin companion)
        if len(profitable_all) >= 3:
            risk_only = [i for i in profitable_all if i["is_expiry_risk"]]
            non_risk = sorted(
                [i for i in profitable_all if not i["is_expiry_risk"]],
                key=lambda i: (i["is_optional"], -(i["unit_price"] - i["unit_cost"])),
            )
            focused_items = risk_only + (non_risk[:1] if len(risk_only) == 1 else non_risk[:1])
            if len(focused_items) >= 2 and len(focused_items) < len(profitable_all):
                focused_pids = (rec["id"], tuple(sorted(i["product_id"] for i in focused_items)))
                if focused_pids not in seen_product_sets:
                    seen_product_sets.add(focused_pids)
                    cand_focused = _optimize_combo_economics(
                        recipe=rec,
                        combo_name=_clean_combo_title(rec["name"], "Essentials Combo"),
                        variant_type="focused_rescue",
                        items=focused_items,
                        window_days=window_days,
                    )
                    if cand_focused:
                        candidates.append(cand_focused)

    # Sort candidates by optimization rank
    candidates.sort(
        key=lambda c: (
            c["expected_expiry_loss_avoided"],
            c["expected_financial_benefit"],
            c["expiry_risk_count"],
            c["expected_sales_probability"],
        ),
        reverse=True,
    )

    active_keys = []
    for cand in candidates:
        active_keys.append(cand["combo_key"])
        default_status = "recommended" if cand["is_recommended"] else "pending_approval"
        existing = conn.execute(
            "SELECT id, status, custom_combo_price, notes FROM recipe_combos WHERE store_id = ? AND combo_key = ?",
            (store_id, cand["combo_key"]),
        ).fetchone()

        if existing:
            preserved_status = (
                existing["status"]
                if existing["status"] in ("approved", "active", "rejected")
                else default_status
            )
            conn.execute(
                """
                UPDATE recipe_combos
                SET combo_name = CASE WHEN status IN ('approved', 'active') THEN combo_name ELSE ? END,
                    items_json = ?,
                    total_cost = ?,
                    normal_selling_price = ?,
                    suggested_combo_price = ?,
                    discount_amount = ?,
                    discount_pct = ?,
                    expected_profit = ?,
                    expected_expiry_loss_avoided = ?,
                    baseline_expected_profit = ?,
                    combo_expected_profit = ?,
                    expected_financial_benefit = ?,
                    expected_sales_probability = ?,
                    expected_unsold_qty = ?,
                    estimated_sellable_combos = ?,
                    expiry_risk_count = ?,
                    priority_score = ?,
                    recommendation_reason = ?,
                    analysis_json = ?,
                    status = ?,
                    window_days = ?,
                    earliest_expiry_date = ?,
                    updated_at = datetime('now')
                WHERE id = ? AND store_id = ?
                """,
                (
                    cand["combo_name"],
                    json.dumps(cand["items"]),
                    cand["total_cost"],
                    cand["normal_selling_price"],
                    cand["suggested_combo_price"],
                    cand["discount_amount"],
                    cand["discount_pct"],
                    cand["expected_profit"],
                    cand["expected_expiry_loss_avoided"],
                    cand["baseline_expected_profit"],
                    cand["combo_expected_profit"],
                    cand["expected_financial_benefit"],
                    cand["expected_sales_probability"],
                    cand["expected_unsold_qty"],
                    cand["estimated_sellable_combos"],
                    cand["expiry_risk_count"],
                    cand["priority_score"],
                    cand["recommendation_reason"],
                    json.dumps(cand["analysis"]),
                    preserved_status,
                    window_days,
                    cand["earliest_expiry_date"],
                    existing["id"],
                    store_id,
                ),
            )
        else:
            conn.execute(
                """
                INSERT INTO recipe_combos (
                    store_id, combo_key, recipe_id, combo_name, variant_type, items_json,
                    total_cost, normal_selling_price, suggested_combo_price,
                    discount_amount, discount_pct, expected_profit,
                    expected_expiry_loss_avoided, baseline_expected_profit,
                    combo_expected_profit, expected_financial_benefit,
                    expected_sales_probability, expected_unsold_qty,
                    estimated_sellable_combos, expiry_risk_count, priority_score,
                    recommendation_reason, analysis_json, status, window_days,
                    earliest_expiry_date
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    store_id,
                    cand["combo_key"],
                    cand["recipe_id"],
                    cand["combo_name"],
                    cand["variant_type"],
                    json.dumps(cand["items"]),
                    cand["total_cost"],
                    cand["normal_selling_price"],
                    cand["suggested_combo_price"],
                    cand["discount_amount"],
                    cand["discount_pct"],
                    cand["expected_profit"],
                    cand["expected_expiry_loss_avoided"],
                    cand["baseline_expected_profit"],
                    cand["combo_expected_profit"],
                    cand["expected_financial_benefit"],
                    cand["expected_sales_probability"],
                    cand["expected_unsold_qty"],
                    cand["estimated_sellable_combos"],
                    cand["expiry_risk_count"],
                    cand["priority_score"],
                    cand["recommendation_reason"],
                    json.dumps(cand["analysis"]),
                    default_status,
                    window_days,
                    cand["earliest_expiry_date"],
                ),
            )

    if active_keys:
        placeholders = ",".join("?" for _ in active_keys)
        conn.execute(
            f"""
            DELETE FROM recipe_combos
            WHERE store_id = ?
              AND status IN ('recommended', 'pending_approval')
              AND combo_key NOT IN ({placeholders})
            """,
            [store_id, *active_keys],
        )
    else:
        conn.execute(
            "DELETE FROM recipe_combos WHERE store_id = ? AND status IN ('recommended', 'pending_approval')",
            (store_id,),
        )

    conn.commit()
    return get_combos_dashboard(conn, store_id=store_id, window_days=window_days, auto_generate=False)


def get_combos_dashboard(
    conn: sqlite3.Connection,
    store_id: int,
    window_days: int = 3,
    status_filter: Optional[str] = None,
    auto_generate: bool = True,
    force_refresh: bool = False,
) -> Dict[str, Any]:
    """Return summary metrics and ranked recipe combos for the current store."""
    _sync_expired_combos(conn, store_id=store_id)
    conn.commit()

    meta_row = conn.execute(
        "SELECT COUNT(*) AS cnt, MAX(window_days) AS last_window FROM recipe_combos WHERE store_id = ?",
        (store_id,),
    ).fetchone()
    existing_cnt = meta_row["cnt"]
    last_window = meta_row["last_window"]
    if force_refresh or (auto_generate and (existing_cnt == 0 or last_window != window_days)):
        return generate_and_persist_combos(conn, store_id=store_id, window_days=window_days)

    velocities = _load_sales_velocity(conn, store_id=store_id)
    _, at_risk_batches = _load_non_expired_batches_by_product(
        conn, store_id=store_id, velocities=velocities, window_days=window_days
    )
    risk_product_ids = {b["product_id"] for b in at_risk_batches}

    recipe_names = {
        r["id"]: r["name"]
        for r in conn.execute("SELECT id, name FROM recipes WHERE store_id = ?", (store_id,)).fetchall()
    }
    all_rows = conn.execute(
        """
        SELECT * FROM recipe_combos
        WHERE store_id = ?
        ORDER BY
            CASE status
                WHEN 'active' THEN 0
                WHEN 'approved' THEN 1
                WHEN 'recommended' THEN 2
                WHEN 'pending_approval' THEN 3
                WHEN 'rejected' THEN 4
                ELSE 5
            END,
            priority_score DESC,
            id DESC
        """,
        (store_id,),
    ).fetchall()
    all_combos = [_row_to_combo_dict(r, recipe_names) for r in all_rows]

    recommended_combos = [
        c for c in all_combos
        if c["status"] in ("recommended", "pending_approval", "approved", "active")
        and c["expected_financial_benefit"] > 0
    ]
    total_loss_avoided = round(
        sum(
            c["expected_expiry_loss_avoided"]
            for c in all_combos
            if c["status"] in ("recommended", "approved", "active")
        ),
        2,
    )

    if status_filter and status_filter != "all":
        filtered = [c for c in all_combos if c["status"] == status_filter]
    else:
        filtered = all_combos

    return {
        "window_days": window_days,
        "summary": {
            "expiry_risk_products": len(risk_product_ids),
            "expiry_risk_batches": len(at_risk_batches),
            "potential_recipe_combos": len(all_combos),
            "recommended_combos": len(recommended_combos),
            "estimated_expiry_loss_avoided": total_loss_avoided,
        },
        "at_risk_products": [
            {
                "product_id": b["product_id"],
                "product_name": b["product_name"],
                "product_sku": b["product_sku"],
                "batch_code": b["batch_code"],
                "quantity": b["quantity"],
                "unit": b["product_unit"],
                "expiry_date": b["expiry_date"],
                "days_until_expiry": b["days_until_expiry"],
                "expected_unsold_qty": b["expected_unsold_qty"],
            }
            for b in at_risk_batches
        ],
        "combos": filtered,
    }


def update_combo(
    conn: sqlite3.Connection,
    store_id: int,
    combo_id: int,
    payload: ComboUpdateRequest,
) -> Dict[str, Any]:
    """Approve, reject, edit pricing/name, or activate a recipe combo offer."""
    _sync_expired_combos(conn, store_id=store_id)
    row = conn.execute(
        "SELECT * FROM recipe_combos WHERE id = ? AND store_id = ?",
        (combo_id, store_id),
    ).fetchone()
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Recipe combo {combo_id} not found",
        )

    current = dict(row)
    updates: Dict[str, Any] = {}

    if payload.status is not None:
        if current["status"] == "expired" and payload.status in ("approved", "active"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot approve or activate an expired combo.",
            )
        if payload.status == "active" and current["status"] not in ("approved", "active"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Combo must be approved by the shop owner before activation.",
            )
        updates["status"] = payload.status
        if payload.status == "approved":
            updates["approved_at"] = "datetime('now')"
        elif payload.status == "active":
            updates["activated_at"] = "datetime('now')"

    if payload.combo_name is not None:
        updates["combo_name"] = payload.combo_name.strip()

    if payload.notes is not None:
        updates["notes"] = payload.notes.strip()

    if payload.custom_combo_price is not None:
        new_price = round(float(payload.custom_combo_price), 2)
        total_cost = float(current["total_cost"])
        normal_price = float(current["normal_selling_price"])
        if new_price <= total_cost:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Combo selling price (₹{new_price:.2f}) must exceed total cost (₹{total_cost:.2f}).",
            )
        if new_price > normal_price:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Combo selling price (₹{new_price:.2f}) cannot exceed normal selling price (₹{normal_price:.2f}).",
            )
        discount_amount = round(normal_price - new_price, 2)
        discount_pct = round((discount_amount / normal_price) * 100, 2) if normal_price > 0 else 0.0
        expected_profit = round(new_price - total_cost, 2)
        updates["custom_combo_price"] = new_price
        updates["discount_amount"] = discount_amount
        updates["discount_pct"] = discount_pct
        updates["expected_profit"] = expected_profit

    if updates:
        set_parts = []
        values: List[Any] = []
        for col, val in updates.items():
            if val == "datetime('now')":
                set_parts.append(f"{col} = datetime('now')")
            else:
                set_parts.append(f"{col} = ?")
                values.append(val)
        set_parts.append("updated_at = datetime('now')")
        values.extend([combo_id, store_id])
        conn.execute(
            f"UPDATE recipe_combos SET {', '.join(set_parts)} WHERE id = ? AND store_id = ?",
            values,
        )
        conn.commit()

    updated_row = conn.execute(
        "SELECT * FROM recipe_combos WHERE id = ? AND store_id = ?",
        (combo_id, store_id),
    ).fetchone()
    recipe_names = {
        r["id"]: r["name"]
        for r in conn.execute("SELECT id, name FROM recipes WHERE store_id = ?", (store_id,)).fetchall()
    }
    return _row_to_combo_dict(updated_row, recipe_names)
