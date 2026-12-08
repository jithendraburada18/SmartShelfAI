"""Module 3: Market Basket Analysis using Apriori / FP-Growth."""

import json
import sqlite3
from typing import Any, Dict, List

from fastapi import HTTPException, status
from mlxtend.frequent_patterns import apriori, association_rules, fpgrowth
from mlxtend.preprocessing import TransactionEncoder
import pandas as pd

from app.schemas import TransactionCreate


def list_transactions(conn: sqlite3.Connection, limit: int = 50) -> List[Dict[str, Any]]:
    rows = conn.execute(
        "SELECT * FROM transactions ORDER BY id DESC LIMIT ?",
        (limit,),
    ).fetchall()
    products = {
        r["id"]: r["name"]
        for r in conn.execute("SELECT id, name FROM products").fetchall()
    }
    result = []
    for row in rows:
        item_ids = json.loads(row["items_json"])
        result.append(
            {
                "id": row["id"],
                "transaction_code": row["transaction_code"],
                "product_ids": item_ids,
                "product_names": [products.get(pid, f"Product #{pid}") for pid in item_ids],
                "total_amount": row["total_amount"],
                "created_at": row["created_at"],
            }
        )
    return result


def record_transaction(
    conn: sqlite3.Connection,
    payload: TransactionCreate,
) -> Dict[str, Any]:
    unique_ids = list(dict.fromkeys(payload.product_ids))
    placeholders = ",".join("?" for _ in unique_ids)
    rows = conn.execute(
        f"SELECT id, name, unit_price FROM products WHERE id IN ({placeholders})",
        unique_ids,
    ).fetchall()

    if len(rows) != len(unique_ids):
        found = {r["id"] for r in rows}
        missing = [pid for pid in unique_ids if pid not in found]
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Products not found: {missing}",
        )

    total = round(sum(float(r["unit_price"]) for r in rows), 2)
    next_num = conn.execute("SELECT COALESCE(MAX(id), 0) + 1 AS n FROM transactions").fetchone()["n"]
    code = f"TX-{next_num:04d}"

    cur = conn.execute(
        "INSERT INTO transactions (transaction_code, items_json, total_amount) VALUES (?, ?, ?)",
        (code, json.dumps(unique_ids), total),
    )
    conn.commit()
    return {
        "id": cur.lastrowid,
        "transaction_code": code,
        "product_ids": unique_ids,
        "product_names": [r["name"] for r in rows],
        "total_amount": total,
    }


def run_market_basket_analysis(
    conn: sqlite3.Connection,
    algorithm: str = "fpgrowth",
    min_support: float = 0.15,
    min_confidence: float = 0.5,
) -> Dict[str, Any]:
    tx_rows = conn.execute("SELECT items_json FROM transactions").fetchall()
    products = {
        r["id"]: {"id": r["id"], "name": r["name"], "sku": r["sku"], "category": r["category"]}
        for r in conn.execute("SELECT id, name, sku, category FROM products").fetchall()
    }

    baskets: List[List[str]] = []
    for row in tx_rows:
        ids = json.loads(row["items_json"])
        names = [products[pid]["name"] for pid in ids if pid in products]
        if names:
            baskets.append(names)

    if len(baskets) < 2:
        return {
            "algorithm": algorithm,
            "transaction_count": len(baskets),
            "min_support": min_support,
            "min_confidence": min_confidence,
            "frequent_itemsets": [],
            "rules": [],
        }

    te = TransactionEncoder()
    encoded = te.fit(baskets).transform(baskets)
    df = pd.DataFrame(encoded, columns=te.columns_)

    algo_fn = fpgrowth if algorithm == "fpgrowth" else apriori
    frequent = algo_fn(df, min_support=min_support, use_colnames=True)

    if frequent.empty:
        return {
            "algorithm": algorithm,
            "transaction_count": len(baskets),
            "min_support": min_support,
            "min_confidence": min_confidence,
            "frequent_itemsets": [],
            "rules": [],
        }

    itemsets_out = [
        {
            "items": sorted(list(row["itemsets"])),
            "support": round(float(row["support"]), 4),
        }
        for _, row in frequent.sort_values("support", ascending=False).head(20).iterrows()
    ]

    rules_df = association_rules(
        frequent,
        metric="confidence",
        min_threshold=min_confidence,
    )

    rules_out = []
    if not rules_df.empty:
        rules_df = rules_df.sort_values(["lift", "confidence"], ascending=False).head(25)
        for _, row in rules_df.iterrows():
            rules_out.append(
                {
                    "antecedents": sorted(list(row["antecedents"])),
                    "consequents": sorted(list(row["consequents"])),
                    "support": round(float(row["support"]), 4),
                    "confidence": round(float(row["confidence"]), 4),
                    "lift": round(float(row["lift"]), 4),
                }
            )

    return {
        "algorithm": algorithm,
        "transaction_count": len(baskets),
        "min_support": min_support,
        "min_confidence": min_confidence,
        "frequent_itemsets": itemsets_out,
        "rules": rules_out,
    }
