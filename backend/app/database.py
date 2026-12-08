"""SQLite3 database connection, schema initialization, migration, and Vijayawada seed data."""

from contextlib import contextmanager
from datetime import timedelta
import json
from pathlib import Path
import sqlite3
from typing import Generator, Optional

from app.config import get_settings, ist_today


LEGACY_US_SKUS = {
    "SKU-MILK-01",
    "SKU-BRD-01",
    "SKU-EGG-01",
    "SKU-TOM-01",
    "SKU-PAS-01",
    "SKU-BAS-01",
    "SKU-MOZ-01",
    "SKU-AVO-01",
    "SKU-YOG-01",
    "SKU-BAN-01",
    "SKU-OAT-01",
    "SKU-ESP-01",
}


SCHEMA_SQL = """
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sku TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    unit TEXT NOT NULL DEFAULT 'kg',
    unit_price REAL NOT NULL CHECK (unit_price >= 0),
    cost_price REAL NOT NULL DEFAULT 0 CHECK (cost_price >= 0),
    reorder_level INTEGER NOT NULL DEFAULT 10 CHECK (reorder_level >= 0),
    default_shelf_life_days INTEGER NOT NULL DEFAULT 14 CHECK (default_shelf_life_days > 0),
    description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS batches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    batch_code TEXT NOT NULL UNIQUE,
    manufacturer_batch_number TEXT NOT NULL DEFAULT '',
    quantity INTEGER NOT NULL CHECK (quantity >= 0),
    initial_quantity INTEGER NOT NULL CHECK (initial_quantity >= 0),
    manufacturing_date TEXT NOT NULL DEFAULT '',
    arrival_date TEXT NOT NULL,
    expiry_date TEXT NOT NULL,
    supplier TEXT NOT NULL DEFAULT 'Andhra Pradesh Grocery Distributors',
    cost_per_unit REAL NOT NULL DEFAULT 0 CHECK (cost_per_unit >= 0),
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    transaction_code TEXT NOT NULL UNIQUE,
    items_json TEXT NOT NULL,
    total_amount REAL NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS recipes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    cuisine TEXT NOT NULL DEFAULT 'Andhra',
    prep_time_minutes INTEGER NOT NULL DEFAULT 20 CHECK (prep_time_minutes > 0),
    description TEXT NOT NULL DEFAULT '',
    instructions TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS recipe_ingredients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    recipe_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    quantity_required REAL NOT NULL DEFAULT 1 CHECK (quantity_required > 0),
    unit TEXT NOT NULL DEFAULT 'unit',
    is_optional INTEGER NOT NULL DEFAULT 0,
    alternative_product_ids_json TEXT NOT NULL DEFAULT '[]',
    FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    UNIQUE(recipe_id, product_id)
);

CREATE TABLE IF NOT EXISTS recipe_combos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    combo_key TEXT NOT NULL UNIQUE,
    recipe_id INTEGER NOT NULL,
    combo_name TEXT NOT NULL,
    variant_type TEXT NOT NULL DEFAULT 'full_recipe',
    items_json TEXT NOT NULL,
    total_cost REAL NOT NULL DEFAULT 0,
    normal_selling_price REAL NOT NULL DEFAULT 0,
    suggested_combo_price REAL NOT NULL DEFAULT 0,
    custom_combo_price REAL,
    discount_amount REAL NOT NULL DEFAULT 0,
    discount_pct REAL NOT NULL DEFAULT 0,
    expected_profit REAL NOT NULL DEFAULT 0,
    expected_expiry_loss_avoided REAL NOT NULL DEFAULT 0,
    baseline_expected_profit REAL NOT NULL DEFAULT 0,
    combo_expected_profit REAL NOT NULL DEFAULT 0,
    expected_financial_benefit REAL NOT NULL DEFAULT 0,
    expected_sales_probability REAL NOT NULL DEFAULT 0,
    expected_unsold_qty REAL NOT NULL DEFAULT 0,
    estimated_sellable_combos INTEGER NOT NULL DEFAULT 0,
    expiry_risk_count INTEGER NOT NULL DEFAULT 0,
    priority_score REAL NOT NULL DEFAULT 0,
    recommendation_reason TEXT NOT NULL DEFAULT '',
    analysis_json TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'recommended' CHECK (status IN ('recommended', 'pending_approval', 'approved', 'active', 'rejected', 'expired')),
    window_days INTEGER NOT NULL DEFAULT 3,
    earliest_expiry_date TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    approved_at TEXT,
    activated_at TEXT,
    FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    alert_type TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    product_id INTEGER,
    batch_id INTEGER,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'acknowledged', 'resolved')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    resolved_at TEXT,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
    FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS agent_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workflow_name TEXT NOT NULL,
    goal TEXT NOT NULL,
    status TEXT NOT NULL,
    steps_json TEXT NOT NULL,
    summary TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
"""


def get_connection(db_path: Optional[Path] = None) -> sqlite3.Connection:
    """Create a configured SQLite3 connection with Row factory and foreign keys."""
    target = db_path or get_settings().resolved_db_path
    target.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(target), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


@contextmanager
def db_session(db_path: Optional[Path] = None) -> Generator[sqlite3.Connection, None, None]:
    """Context manager yielding a SQLite3 connection with commit/rollback handling."""
    conn = get_connection(db_path)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _ensure_batch_columns(conn: sqlite3.Connection) -> None:
    """Safely add optional batch metadata columns to existing SQLite databases."""
    existing_cols = {
        row["name"] for row in conn.execute("PRAGMA table_info(batches)").fetchall()
    }
    if "manufacturer_batch_number" not in existing_cols:
        conn.execute(
            "ALTER TABLE batches ADD COLUMN manufacturer_batch_number TEXT NOT NULL DEFAULT ''"
        )
    if "manufacturing_date" not in existing_cols:
        conn.execute(
            "ALTER TABLE batches ADD COLUMN manufacturing_date TEXT NOT NULL DEFAULT ''"
        )


def _ensure_recipe_columns(conn: sqlite3.Connection) -> None:
    """Safely add approved-alternatives column to existing recipe_ingredients tables."""
    existing_cols = {
        row["name"]
        for row in conn.execute("PRAGMA table_info(recipe_ingredients)").fetchall()
    }
    if "alternative_product_ids_json" not in existing_cols:
        conn.execute(
            "ALTER TABLE recipe_ingredients ADD COLUMN alternative_product_ids_json TEXT NOT NULL DEFAULT '[]'"
        )


def init_db(db_path: Optional[Path] = None, seed: bool = True) -> None:
    """Initialize SQLite3 tables, migrate legacy US seed rows if found, and populate Vijayawada data."""
    with db_session(db_path) as conn:
        conn.executescript(SCHEMA_SQL)
        _ensure_batch_columns(conn)
        _ensure_recipe_columns(conn)
        if seed:
            _migrate_legacy_us_seed_if_present(conn)
            existing = conn.execute("SELECT COUNT(*) AS cnt FROM products").fetchone()["cnt"]
            if existing == 0:
                _seed_initial_data(conn)


def _migrate_legacy_us_seed_if_present(conn: sqlite3.Connection) -> None:
    """Replace legacy US seed products/recipes/transactions while preserving user-created products."""
    rows = conn.execute("SELECT id, sku FROM products").fetchall()
    legacy_ids = [r["id"] for r in rows if r["sku"] in LEGACY_US_SKUS]
    if not legacy_ids:
        return

    placeholders = ",".join("?" for _ in legacy_ids)
    # Remove legacy seed products (cascades to their batches & recipe_ingredients)
    conn.execute(f"DELETE FROM products WHERE id IN ({placeholders})", legacy_ids)

    # Clean up legacy US recipes, transactions, alerts, and agent runs
    conn.execute(
        "DELETE FROM recipes WHERE name IN (?, ?, ?, ?)",
        (
            "Caprese Pasta",
            "Avocado Egg Sourdough Toast",
            "Banana Oat Yogurt Bowl",
            "Morning Cafe & Toast Combo",
        ),
    )
    conn.execute("DELETE FROM transactions")
    conn.execute("DELETE FROM alerts")
    conn.execute("DELETE FROM agent_runs")

    # Seed localized Vijayawada data (preserving any user-created products untouched)
    _seed_initial_data(conn)


def _seed_initial_data(conn: sqlite3.Connection) -> None:
    today = ist_today()

    # Illustrative sample grocery products & pricing for Vijayawada, Andhra Pradesh (INR)
    products = [
        # Rice and Grains
        ("SKU-RICE-SM01", "Sona Masoori Rice", "Rice and Grains", "kg", 62.00, 48.00, 30, 365, "Aged Kurnool/Krishna Sona Masoori rice (sample price)"),
        ("SKU-RICE-BS01", "Basmati Rice", "Rice and Grains", "kg", 118.00, 92.00, 15, 365, "Long-grain aromatic basmati rice (sample price)"),
        ("SKU-RICE-ID01", "Idli Rice", "Rice and Grains", "kg", 56.00, 43.00, 20, 365, "Parboiled short-grain idli rice (sample price)"),
        ("SKU-ATTA-01", "Wheat Flour (Atta)", "Rice and Grains", "kg", 54.00, 41.00, 20, 120, "Chakki fresh whole wheat atta (sample price)"),
        ("SKU-RAGI-01", "Ragi Flour", "Rice and Grains", "Packet", 48.00, 35.00, 10, 150, "500g finger millet flour packet (sample price)"),

        # Pulses and Dals
        ("SKU-DAL-TO01", "Toor Dal", "Pulses and Dals", "kg", 165.00, 135.00, 20, 240, "Unpolished split pigeon peas (sample price)"),
        ("SKU-DAL-MO01", "Moong Dal", "Pulses and Dals", "kg", 130.00, 104.00, 12, 240, "Split yellow moong dal (sample price)"),
        ("SKU-DAL-UR01", "Urad Dal", "Pulses and Dals", "kg", 145.00, 118.00, 12, 240, "Whole & split black gram for idli/dosa (sample price)"),
        ("SKU-DAL-CH01", "Chana Dal", "Pulses and Dals", "kg", 98.00, 76.00, 12, 240, "Split Bengal gram dal (sample price)"),
        ("SKU-DAL-MA01", "Masoor Dal", "Pulses and Dals", "kg", 115.00, 90.00, 10, 240, "Split red lentils (sample price)"),

        # Vegetables
        ("SKU-VEG-TOM01", "Tomatoes", "Vegetables", "kg", 40.00, 26.00, 20, 5, "Fresh Krishna district local tomatoes (sample price)"),
        ("SKU-VEG-ONI01", "Onions", "Vegetables", "kg", 48.00, 34.00, 25, 14, "Dry red cooking onions (sample price)"),
        ("SKU-VEG-POT01", "Potatoes", "Vegetables", "kg", 36.00, 24.00, 25, 20, "Fresh table potatoes (sample price)"),
        ("SKU-VEG-CHI01", "Green Chillies", "Vegetables", "Packet", 20.00, 12.00, 12, 5, "250g spicy Guntur green chillies (sample price)"),
        ("SKU-VEG-BRI01", "Brinjal", "Vegetables", "kg", 45.00, 30.00, 10, 5, "Fresh purple brinjal for curry & gutti vankaya (sample price)"),
        ("SKU-VEG-OKR01", "Okra (Ladies Finger)", "Vegetables", "kg", 52.00, 36.00, 10, 4, "Tender green bendakaya (sample price)"),
        ("SKU-VEG-DRM01", "Drumstick", "Vegetables", "Bunch", 35.00, 22.00, 10, 5, "Fresh munagakaya bunch (4 sticks) for sambar (sample price)"),
        ("SKU-VEG-CUR01", "Curry Leaves", "Vegetables", "Bunch", 10.00, 5.00, 15, 3, "Fresh aromatic karivepaku bunch (sample price)"),

        # Fruits
        ("SKU-FRU-BAN01", "Bananas", "Fruits", "Dozen", 60.00, 42.00, 12, 4, "Sweet Chakkarakeli / Yelakki bananas (sample price)"),
        ("SKU-FRU-MAN01", "Mangoes (Seasonal)", "Fruits", "kg", 120.00, 85.00, 12, 5, "Banganapalli mangoes — seasonal Vijayawada favourite (sample price)"),
        ("SKU-FRU-PAP01", "Papaya", "Fruits", "Piece", 55.00, 36.00, 8, 5, "Ripe farm-fresh papaya (sample price)"),
        ("SKU-FRU-GUA01", "Guava", "Fruits", "kg", 70.00, 48.00, 10, 5, "Crisp white/pink guava (sample price)"),
        ("SKU-FRU-SWL01", "Sweet Lime", "Fruits", "kg", 80.00, 56.00, 10, 10, "Juicy mosambi for fresh juice (sample price)"),
        ("SKU-FRU-APP01", "Apples", "Fruits", "kg", 180.00, 140.00, 10, 14, "Fresh Royal Gala / Shimla apples (sample price)"),

        # Dairy Products
        ("SKU-DRY-MLK01", "Amul Milk", "Dairy Products", "L", 66.00, 58.00, 25, 2, "1L fresh pasteurised full-cream milk (sample price)"),
        ("SKU-DRY-CRD01", "Curd", "Dairy Products", "Packet", 42.00, 33.00, 20, 3, "500g thick fresh dahi / perugu packet (sample price)"),
        ("SKU-DRY-PAN01", "Paneer", "Dairy Products", "Pack", 95.00, 72.00, 10, 6, "200g fresh malai paneer block (sample price)"),
        ("SKU-DRY-BUT01", "Butter", "Dairy Products", "Pack", 58.00, 46.00, 12, 60, "100g pasteurised table butter (sample price)"),
        ("SKU-DRY-GHE01", "Ghee", "Dairy Products", "Bottle", 340.00, 285.00, 8, 180, "500ml pure cow ghee jar (sample price)"),
        ("SKU-DRY-CHS01", "Cheese", "Dairy Products", "Box", 135.00, 108.00, 8, 90, "200g processed cheese slices/block (sample price)"),

        # Cooking Essentials
        ("SKU-ESS-GNO01", "Groundnut Oil", "Cooking Essentials", "L", 185.00, 152.00, 18, 240, "1L cold-pressed/refined groundnut cooking oil (sample price)"),
        ("SKU-ESS-SFO01", "Sunflower Oil", "Cooking Essentials", "L", 148.00, 122.00, 18, 240, "1L refined sunflower oil pouch (sample price)"),
        ("SKU-ESS-TUR01", "Turmeric Powder", "Cooking Essentials", "Packet", 55.00, 39.00, 15, 365, "200g pure pasupu / turmeric powder (sample price)"),
        ("SKU-ESS-CHI01", "Red Chilli Powder", "Cooking Essentials", "Packet", 75.00, 54.00, 15, 365, "200g everyday red chilli powder (sample price)"),
        ("SKU-ESS-COR01", "Coriander Powder", "Cooking Essentials", "Packet", 52.00, 37.00, 12, 365, "200g dhaniya powder (sample price)"),
        ("SKU-ESS-MUS01", "Mustard Seeds", "Cooking Essentials", "g", 38.00, 26.00, 12, 365, "200g aavalu / mustard seeds pack (sample price)"),
        ("SKU-ESS-TAM01", "Tamarind", "Cooking Essentials", "kg", 160.00, 120.00, 10, 180, "Seedless chintapandu / tamarind (sample price)"),
        ("SKU-ESS-JAG01", "Jaggery", "Cooking Essentials", "kg", 78.00, 56.00, 12, 180, "Organic Anakapalle bellam / jaggery (sample price)"),
        ("SKU-ESS-SUG01", "Sugar", "Cooking Essentials", "kg", 46.00, 38.00, 20, 365, "Refined white crystal sugar (sample price)"),
        ("SKU-ESS-SLT01", "Salt", "Cooking Essentials", "Packet", 28.00, 20.00, 25, 730, "1kg iodised crystal/table salt (sample price)"),
        ("SKU-ESS-TEA01", "Tea Powder", "Cooking Essentials", "Packet", 130.00, 98.00, 12, 240, "250g strong Assam/CTC tea dust packet (sample price)"),
        ("SKU-ESS-NUT01", "Roasted Groundnuts", "Cooking Essentials", "Packet", 85.00, 64.00, 12, 120, "500g peanuts for dosa/idli groundnut chutney (sample price)"),

        # Bakery and Packaged Products
        ("SKU-PKG-BRD01", "Bread", "Bakery and Packaged Products", "Packet", 45.00, 34.00, 15, 4, "400g fresh sliced white/milk bread (sample price)"),
        ("SKU-PKG-BIS01", "Biscuits", "Bakery and Packaged Products", "Pack", 35.00, 25.00, 20, 180, "Family pack tea-time biscuits (sample price)"),
        ("SKU-PKG-RSK01", "Rusk", "Bakery and Packaged Products", "Packet", 50.00, 36.00, 12, 90, "300g crispy suji bakery rusk (sample price)"),
        ("SKU-PKG-NDL01", "Instant Noodles", "Bakery and Packaged Products", "Pack", 56.00, 44.00, 18, 240, "280g 4-pack masala instant noodles (sample price)"),
        ("SKU-PKG-CRL01", "Breakfast Cereals", "Bakery and Packaged Products", "Box", 175.00, 135.00, 8, 240, "400g corn flakes breakfast box (sample price)"),
        ("SKU-PKG-PCK01", "Pickles", "Bakery and Packaged Products", "Bottle", 110.00, 78.00, 10, 365, "300g mixed vegetable pickle jar (sample price)"),

        # Regional Products
        ("SKU-REG-GON01", "Gongura Pickle", "Regional Products", "Bottle", 135.00, 92.00, 10, 365, "300g authentic Andhra gongura niluva pachadi (sample price)"),
        ("SKU-REG-AVA01", "Andhra Avakaya Pickle", "Regional Products", "Bottle", 195.00, 138.00, 10, 365, "500g traditional Vijayawada mango avakaya (sample price)"),
        ("SKU-REG-GNT01", "Guntur Chilli Powder", "Regional Products", "Packet", 165.00, 122.00, 12, 365, "500g Teja/Sannam Guntur mirchi powder (sample price)"),
        ("SKU-REG-IDL01", "Idli Batter", "Regional Products", "Packet", 65.00, 44.00, 15, 3, "1kg fresh stone-ground idli batter (sample price)"),
        ("SKU-REG-DOS01", "Dosa Batter", "Regional Products", "Packet", 68.00, 46.00, 15, 3, "1kg fresh fermented dosa batter (sample price)"),
        ("SKU-REG-PAP01", "Papad", "Regional Products", "Packet", 48.00, 32.00, 12, 180, "200g crispy urad dal appadam/papad (sample price)"),
        ("SKU-REG-SNK01", "Traditional Snacks", "Regional Products", "Packet", 75.00, 50.00, 12, 45, "250g Janthikalu / Andhra mixture (sample price)"),
    ]

    for row in products:
        conn.execute(
            """
            INSERT OR IGNORE INTO products (
                sku, name, category, unit, unit_price, cost_price,
                reorder_level, default_shelf_life_days, description
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            row,
        )

    prod_rows = conn.execute("SELECT id, sku, cost_price FROM products").fetchall()
    sku_to_id = {r["sku"]: r["id"] for r in prod_rows}
    sku_to_cost = {r["sku"]: r["cost_price"] for r in prod_rows}

    # Illustrative batches with realistic shelf lives & Vijayawada/AP demonstration suppliers
    batches = [
        # Short shelf life: Dairy, Bakery, Idli/Dosa Batter, Fresh Produce
        (sku_to_id["SKU-DRY-MLK01"], "B-MLK-001", 10, 24, (today - timedelta(days=1)).isoformat(), today.isoformat(), "Local Dairy Distributor", sku_to_cost["SKU-DRY-MLK01"], "Expiring Today — front shelf FEFO"),
        (sku_to_id["SKU-DRY-MLK01"], "B-MLK-002", 12, 20, today.isoformat(), (today + timedelta(days=1)).isoformat(), "Local Dairy Distributor", sku_to_cost["SKU-DRY-MLK01"], "Expires Tomorrow — morning arrival"),
        (sku_to_id["SKU-DRY-CRD01"], "B-CRD-001", 14, 24, (today - timedelta(days=2)).isoformat(), (today + timedelta(days=1)).isoformat(), "Local Dairy Distributor", sku_to_cost["SKU-DRY-CRD01"], "Short shelf life curd packets"),
        (sku_to_id["SKU-DRY-CRD01"], "B-CRD-002", 18, 18, today.isoformat(), (today + timedelta(days=3)).isoformat(), "Local Dairy Distributor", sku_to_cost["SKU-DRY-CRD01"], "Fresh batch"),
        (sku_to_id["SKU-DRY-PAN01"], "B-PAN-001", 12, 16, (today - timedelta(days=3)).isoformat(), (today + timedelta(days=3)).isoformat(), "Local Dairy Distributor", sku_to_cost["SKU-DRY-PAN01"], "Chiller shelf A"),
        (sku_to_id["SKU-PKG-BRD01"], "B-BRD-001", 9, 18, (today - timedelta(days=3)).isoformat(), (today + timedelta(days=1)).isoformat(), "Andhra Pradesh Grocery Distributors", sku_to_cost["SKU-PKG-BRD01"], "Prioritize FEFO sale"),
        (sku_to_id["SKU-REG-IDL01"], "B-IDL-001", 8, 16, (today - timedelta(days=2)).isoformat(), (today + timedelta(days=1)).isoformat(), "Andhra Pradesh Grocery Distributors", sku_to_cost["SKU-REG-IDL01"], "Breakfast batter chiller"),
        (sku_to_id["SKU-REG-DOS01"], "B-DOS-001", 18, 22, (today - timedelta(days=1)).isoformat(), (today + timedelta(days=2)).isoformat(), "Andhra Pradesh Grocery Distributors", sku_to_cost["SKU-REG-DOS01"], "Breakfast batter chiller"),
        (sku_to_id["SKU-VEG-TOM01"], "B-TOM-001", 12, 25, (today - timedelta(days=3)).isoformat(), (today + timedelta(days=2)).isoformat(), "Krishna District Vegetable Suppliers", sku_to_cost["SKU-VEG-TOM01"], "Low stock — check morning mandi"),
        (sku_to_id["SKU-VEG-CUR01"], "B-CUR-001", 14, 25, (today - timedelta(days=2)).isoformat(), today.isoformat(), "Krishna District Vegetable Suppliers", sku_to_cost["SKU-VEG-CUR01"], "Expiring Today — pair with dosa/sambar"),
        (sku_to_id["SKU-VEG-OKR01"], "B-OKR-001", 12, 15, (today - timedelta(days=2)).isoformat(), (today + timedelta(days=2)).isoformat(), "Krishna District Vegetable Suppliers", sku_to_cost["SKU-VEG-OKR01"], "Fresh crate"),
        (sku_to_id["SKU-FRU-BAN01"], "B-BAN-001", 10, 18, (today - timedelta(days=2)).isoformat(), (today + timedelta(days=2)).isoformat(), "Local Fruit Wholesale Market", sku_to_cost["SKU-FRU-BAN01"], "Ripe Chakkarakeli bananas"),
        (sku_to_id["SKU-FRU-MAN01"], "B-MAN-001", 15, 22, (today - timedelta(days=2)).isoformat(), (today + timedelta(days=3)).isoformat(), "Local Fruit Wholesale Market", sku_to_cost["SKU-FRU-MAN01"], "Seasonal Banganapalli mangoes"),

        # Medium & Long shelf life: Rice, Dals, Oils, Spices, Packaged, Regional
        (sku_to_id["SKU-RICE-SM01"], "B-RICE-001", 65, 80, (today - timedelta(days=15)).isoformat(), (today + timedelta(days=320)).isoformat(), "Vijayawada Wholesale Rice Suppliers", sku_to_cost["SKU-RICE-SM01"], "Main grain bay"),
        (sku_to_id["SKU-RICE-BS01"], "B-BAS-001", 25, 30, (today - timedelta(days=10)).isoformat(), (today + timedelta(days=340)).isoformat(), "Vijayawada Wholesale Rice Suppliers", sku_to_cost["SKU-RICE-BS01"], "Grain bay"),
        (sku_to_id["SKU-RICE-ID01"], "B-IDR-001", 30, 35, (today - timedelta(days=12)).isoformat(), (today + timedelta(days=330)).isoformat(), "Vijayawada Wholesale Rice Suppliers", sku_to_cost["SKU-RICE-ID01"], "Grain bay"),
        (sku_to_id["SKU-ATTA-01"], "B-ATT-001", 32, 40, (today - timedelta(days=8)).isoformat(), (today + timedelta(days=100)).isoformat(), "Vijayawada Wholesale Rice Suppliers", sku_to_cost["SKU-ATTA-01"], "Dry shelf"),
        (sku_to_id["SKU-RAGI-01"], "B-RAG-001", 16, 20, (today - timedelta(days=10)).isoformat(), (today + timedelta(days=120)).isoformat(), "Vijayawada Wholesale Rice Suppliers", sku_to_cost["SKU-RAGI-01"], "Millet shelf"),
        (sku_to_id["SKU-DAL-TO01"], "B-TOR-001", 16, 30, (today - timedelta(days=14)).isoformat(), (today + timedelta(days=210)).isoformat(), "Andhra Pradesh Grocery Distributors", sku_to_cost["SKU-DAL-TO01"], "Below reorder level"),
        (sku_to_id["SKU-DAL-MO01"], "B-MNG-001", 20, 25, (today - timedelta(days=10)).isoformat(), (today + timedelta(days=210)).isoformat(), "Andhra Pradesh Grocery Distributors", sku_to_cost["SKU-DAL-MO01"], "Pulses bay"),
        (sku_to_id["SKU-DAL-UR01"], "B-URD-001", 22, 25, (today - timedelta(days=10)).isoformat(), (today + timedelta(days=210)).isoformat(), "Andhra Pradesh Grocery Distributors", sku_to_cost["SKU-DAL-UR01"], "Pulses bay"),
        (sku_to_id["SKU-DAL-CH01"], "B-CHN-001", 18, 20, (today - timedelta(days=10)).isoformat(), (today + timedelta(days=210)).isoformat(), "Andhra Pradesh Grocery Distributors", sku_to_cost["SKU-DAL-CH01"], "Pulses bay"),
        (sku_to_id["SKU-DAL-MA01"], "B-MSR-001", 15, 20, (today - timedelta(days=10)).isoformat(), (today + timedelta(days=210)).isoformat(), "Andhra Pradesh Grocery Distributors", sku_to_cost["SKU-DAL-MA01"], "Pulses bay"),
        (sku_to_id["SKU-VEG-ONI01"], "B-ONI-001", 35, 45, (today - timedelta(days=3)).isoformat(), (today + timedelta(days=11)).isoformat(), "Krishna District Vegetable Suppliers", sku_to_cost["SKU-VEG-ONI01"], "Dry vegetable crate"),
        (sku_to_id["SKU-VEG-POT01"], "B-POT-001", 40, 50, (today - timedelta(days=4)).isoformat(), (today + timedelta(days=16)).isoformat(), "Krishna District Vegetable Suppliers", sku_to_cost["SKU-VEG-POT01"], "Dry vegetable crate"),
        (sku_to_id["SKU-VEG-CHI01"], "B-GCH-001", 18, 24, (today - timedelta(days=1)).isoformat(), (today + timedelta(days=4)).isoformat(), "Krishna District Vegetable Suppliers", sku_to_cost["SKU-VEG-CHI01"], "Fresh produce"),
        (sku_to_id["SKU-VEG-BRI01"], "B-BRI-001", 14, 18, (today - timedelta(days=1)).isoformat(), (today + timedelta(days=4)).isoformat(), "Krishna District Vegetable Suppliers", sku_to_cost["SKU-VEG-BRI01"], "Fresh produce"),
        (sku_to_id["SKU-VEG-DRM01"], "B-DRM-001", 16, 20, (today - timedelta(days=1)).isoformat(), (today + timedelta(days=4)).isoformat(), "Krishna District Vegetable Suppliers", sku_to_cost["SKU-VEG-DRM01"], "Sambar vegetable"),
        (sku_to_id["SKU-FRU-PAP01"], "B-PAP-001", 10, 12, (today - timedelta(days=1)).isoformat(), (today + timedelta(days=4)).isoformat(), "Local Fruit Wholesale Market", sku_to_cost["SKU-FRU-PAP01"], "Fruit rack"),
        (sku_to_id["SKU-FRU-GUA01"], "B-GUA-001", 14, 16, (today - timedelta(days=1)).isoformat(), (today + timedelta(days=4)).isoformat(), "Local Fruit Wholesale Market", sku_to_cost["SKU-FRU-GUA01"], "Fruit rack"),
        (sku_to_id["SKU-FRU-SWL01"], "B-SWL-001", 15, 20, (today - timedelta(days=2)).isoformat(), (today + timedelta(days=8)).isoformat(), "Local Fruit Wholesale Market", sku_to_cost["SKU-FRU-SWL01"], "Fruit rack"),
        (sku_to_id["SKU-FRU-APP01"], "B-APP-001", 16, 20, (today - timedelta(days=3)).isoformat(), (today + timedelta(days=11)).isoformat(), "Local Fruit Wholesale Market", sku_to_cost["SKU-FRU-APP01"], "Fruit rack"),
        (sku_to_id["SKU-DRY-BUT01"], "B-BUT-001", 18, 20, (today - timedelta(days=10)).isoformat(), (today + timedelta(days=45)).isoformat(), "Local Dairy Distributor", sku_to_cost["SKU-DRY-BUT01"], "Chiller"),
        (sku_to_id["SKU-DRY-GHE01"], "B-GHE-001", 14, 16, (today - timedelta(days=15)).isoformat(), (today + timedelta(days=160)).isoformat(), "Local Dairy Distributor", sku_to_cost["SKU-DRY-GHE01"], "Dairy shelf"),
        (sku_to_id["SKU-DRY-CHS01"], "B-CHS-001", 12, 15, (today - timedelta(days=12)).isoformat(), (today + timedelta(days=70)).isoformat(), "Local Dairy Distributor", sku_to_cost["SKU-DRY-CHS01"], "Chiller"),
        (sku_to_id["SKU-ESS-GNO01"], "B-GNO-001", 14, 24, (today - timedelta(days=20)).isoformat(), (today + timedelta(days=200)).isoformat(), "Andhra Pradesh Grocery Distributors", sku_to_cost["SKU-ESS-GNO01"], "Below reorder level"),
        (sku_to_id["SKU-ESS-SFO01"], "B-SFO-001", 26, 30, (today - timedelta(days=15)).isoformat(), (today + timedelta(days=210)).isoformat(), "Andhra Pradesh Grocery Distributors", sku_to_cost["SKU-ESS-SFO01"], "Edible oils aisle"),
        (sku_to_id["SKU-ESS-TUR01"], "B-TUR-001", 24, 30, (today - timedelta(days=20)).isoformat(), (today + timedelta(days=300)).isoformat(), "Guntur Spice Suppliers", sku_to_cost["SKU-ESS-TUR01"], "Spices rack"),
        (sku_to_id["SKU-ESS-CHI01"], "B-RCP-001", 22, 30, (today - timedelta(days=20)).isoformat(), (today + timedelta(days=300)).isoformat(), "Guntur Spice Suppliers", sku_to_cost["SKU-ESS-CHI01"], "Spices rack"),
        (sku_to_id["SKU-ESS-COR01"], "B-COR-001", 20, 25, (today - timedelta(days=20)).isoformat(), (today + timedelta(days=300)).isoformat(), "Guntur Spice Suppliers", sku_to_cost["SKU-ESS-COR01"], "Spices rack"),
        (sku_to_id["SKU-ESS-MUS01"], "B-MUS-001", 20, 25, (today - timedelta(days=20)).isoformat(), (today + timedelta(days=300)).isoformat(), "Guntur Spice Suppliers", sku_to_cost["SKU-ESS-MUS01"], "Tempering spices"),
        (sku_to_id["SKU-ESS-TAM01"], "B-TAM-001", 18, 22, (today - timedelta(days=15)).isoformat(), (today + timedelta(days=160)).isoformat(), "Guntur Spice Suppliers", sku_to_cost["SKU-ESS-TAM01"], "Staples rack"),
        (sku_to_id["SKU-ESS-JAG01"], "B-JAG-001", 18, 22, (today - timedelta(days=15)).isoformat(), (today + timedelta(days=150)).isoformat(), "Andhra Pradesh Grocery Distributors", sku_to_cost["SKU-ESS-JAG01"], "Sweeteners rack"),
        (sku_to_id["SKU-ESS-SUG01"], "B-SUG-001", 35, 40, (today - timedelta(days=15)).isoformat(), (today + timedelta(days=320)).isoformat(), "Andhra Pradesh Grocery Distributors", sku_to_cost["SKU-ESS-SUG01"], "Staples rack"),
        (sku_to_id["SKU-ESS-SLT01"], "B-SLT-001", 40, 45, (today - timedelta(days=20)).isoformat(), (today + timedelta(days=600)).isoformat(), "Andhra Pradesh Grocery Distributors", sku_to_cost["SKU-ESS-SLT01"], "Staples rack"),
        (sku_to_id["SKU-ESS-TEA01"], "B-TEA-001", 20, 25, (today - timedelta(days=15)).isoformat(), (today + timedelta(days=200)).isoformat(), "Andhra Pradesh Grocery Distributors", sku_to_cost["SKU-ESS-TEA01"], "Beverages & chai rack"),
        (sku_to_id["SKU-ESS-NUT01"], "B-NUT-001", 22, 25, (today - timedelta(days=10)).isoformat(), (today + timedelta(days=100)).isoformat(), "Guntur Spice Suppliers", sku_to_cost["SKU-ESS-NUT01"], "Chutney essentials"),
        (sku_to_id["SKU-PKG-BIS01"], "B-BIS-001", 34, 40, (today - timedelta(days=15)).isoformat(), (today + timedelta(days=150)).isoformat(), "Andhra Pradesh Grocery Distributors", sku_to_cost["SKU-PKG-BIS01"], "Snacks aisle"),
        (sku_to_id["SKU-PKG-RSK01"], "B-RSK-001", 18, 24, (today - timedelta(days=12)).isoformat(), (today + timedelta(days=75)).isoformat(), "Andhra Pradesh Grocery Distributors", sku_to_cost["SKU-PKG-RSK01"], "Bakery shelf"),
        (sku_to_id["SKU-PKG-NDL01"], "B-NDL-001", 28, 35, (today - timedelta(days=15)).isoformat(), (today + timedelta(days=200)).isoformat(), "Andhra Pradesh Grocery Distributors", sku_to_cost["SKU-PKG-NDL01"], "Packaged foods"),
        (sku_to_id["SKU-PKG-CRL01"], "B-CRL-001", 14, 18, (today - timedelta(days=15)).isoformat(), (today + timedelta(days=200)).isoformat(), "Andhra Pradesh Grocery Distributors", sku_to_cost["SKU-PKG-CRL01"], "Breakfast shelf"),
        (sku_to_id["SKU-PKG-PCK01"], "B-PCK-001", 15, 20, (today - timedelta(days=20)).isoformat(), (today + timedelta(days=300)).isoformat(), "Guntur Spice Suppliers", sku_to_cost["SKU-PKG-PCK01"], "Pickles shelf"),
        (sku_to_id["SKU-REG-GON01"], "B-GON-001", 18, 24, (today - timedelta(days=15)).isoformat(), (today + timedelta(days=320)).isoformat(), "Guntur Spice Suppliers", sku_to_cost["SKU-REG-GON01"], "Andhra regional aisle"),
        (sku_to_id["SKU-REG-AVA01"], "B-AVA-001", 16, 20, (today - timedelta(days=15)).isoformat(), (today + timedelta(days=320)).isoformat(), "Guntur Spice Suppliers", sku_to_cost["SKU-REG-AVA01"], "Andhra regional aisle"),
        (sku_to_id["SKU-REG-GNT01"], "B-GNT-001", 20, 25, (today - timedelta(days=20)).isoformat(), (today + timedelta(days=320)).isoformat(), "Guntur Spice Suppliers", sku_to_cost["SKU-REG-GNT01"], "Andhra regional aisle"),
        (sku_to_id["SKU-REG-PAP01"], "B-PAP-001", 20, 25, (today - timedelta(days=15)).isoformat(), (today + timedelta(days=160)).isoformat(), "Andhra Pradesh Grocery Distributors", sku_to_cost["SKU-REG-PAP01"], "Andhra regional aisle"),
        (sku_to_id["SKU-REG-SNK01"], "B-SNK-001", 18, 22, (today - timedelta(days=8)).isoformat(), (today + timedelta(days=35)).isoformat(), "Andhra Pradesh Grocery Distributors", sku_to_cost["SKU-REG-SNK01"], "Regional snacks"),
    ]

    for b in batches:
        conn.execute(
            """
            INSERT OR IGNORE INTO batches (
                product_id, batch_code, quantity, initial_quantity,
                arrival_date, expiry_date, supplier, cost_per_unit, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            b,
        )

    # Realistic Vijayawada grocery shopping baskets for Market Basket Analysis (support >= 15%)
    baskets = [
        # Idli Batter -> Sambar Ingredients (Toor Dal, Drumstick, Tamarind)
        ["SKU-REG-IDL01", "SKU-DAL-TO01", "SKU-VEG-DRM01", "SKU-ESS-TAM01"],
        ["SKU-REG-IDL01", "SKU-DAL-TO01", "SKU-VEG-DRM01", "SKU-ESS-TAM01"],
        ["SKU-REG-IDL01", "SKU-DAL-TO01", "SKU-VEG-DRM01"],
        ["SKU-REG-IDL01", "SKU-DAL-TO01", "SKU-ESS-TAM01"],

        # Dosa Batter -> Groundnut Chutney Ingredients (Roasted Groundnuts, Green Chillies, Curry Leaves)
        ["SKU-REG-DOS01", "SKU-ESS-NUT01", "SKU-VEG-CHI01", "SKU-VEG-CUR01"],
        ["SKU-REG-DOS01", "SKU-ESS-NUT01", "SKU-VEG-CHI01", "SKU-VEG-CUR01"],
        ["SKU-REG-DOS01", "SKU-ESS-NUT01", "SKU-VEG-CHI01"],
        ["SKU-REG-DOS01", "SKU-ESS-NUT01", "SKU-VEG-CUR01"],

        # Rice -> Toor Dal & Groundnut Oil -> Red Chilli Powder
        ["SKU-RICE-SM01", "SKU-DAL-TO01", "SKU-ESS-GNO01", "SKU-ESS-CHI01"],
        ["SKU-RICE-SM01", "SKU-DAL-TO01", "SKU-ESS-GNO01", "SKU-ESS-CHI01"],
        ["SKU-RICE-SM01", "SKU-DAL-TO01", "SKU-ESS-GNO01", "SKU-ESS-CHI01"],
        ["SKU-RICE-SM01", "SKU-DAL-TO01", "SKU-ESS-GNO01", "SKU-ESS-CHI01"],

        # Tea Powder -> Biscuits & Amul Milk -> Bread
        ["SKU-ESS-TEA01", "SKU-PKG-BIS01", "SKU-DRY-MLK01", "SKU-PKG-BRD01"],
        ["SKU-ESS-TEA01", "SKU-PKG-BIS01", "SKU-DRY-MLK01", "SKU-PKG-BRD01"],
        ["SKU-ESS-TEA01", "SKU-PKG-BIS01", "SKU-DRY-MLK01", "SKU-PKG-BRD01"],
        ["SKU-ESS-TEA01", "SKU-PKG-BIS01", "SKU-DRY-MLK01", "SKU-PKG-BRD01"],

        # Curd -> Bananas & Onions -> Tomatoes
        ["SKU-DRY-CRD01", "SKU-FRU-BAN01", "SKU-VEG-ONI01", "SKU-VEG-TOM01"],
        ["SKU-DRY-CRD01", "SKU-FRU-BAN01", "SKU-VEG-ONI01", "SKU-VEG-TOM01"],
        ["SKU-DRY-CRD01", "SKU-FRU-BAN01", "SKU-VEG-ONI01", "SKU-VEG-TOM01"],
        ["SKU-DRY-CRD01", "SKU-FRU-BAN01", "SKU-VEG-ONI01", "SKU-VEG-TOM01"],

        # Mangoes -> Sugar (seasonal)
        ["SKU-FRU-MAN01", "SKU-ESS-SUG01", "SKU-DRY-MLK01"],
        ["SKU-FRU-MAN01", "SKU-ESS-SUG01", "SKU-DRY-MLK01"],
        ["SKU-FRU-MAN01", "SKU-ESS-SUG01"],
        ["SKU-FRU-MAN01", "SKU-ESS-SUG01"],

        # Additional regional & staple baskets
        ["SKU-RICE-SM01", "SKU-REG-GON01", "SKU-REG-PAP01"],
        ["SKU-ATTA-01", "SKU-DRY-PAN01", "SKU-DRY-BUT01", "SKU-VEG-TOM01", "SKU-VEG-ONI01"],
    ]

    price_rows = conn.execute("SELECT sku, unit_price FROM products").fetchall()
    sku_to_price = {r["sku"]: r["unit_price"] for r in price_rows}

    for idx, skus in enumerate(baskets, start=1):
        pids = [sku_to_id[s] for s in skus]
        total = round(sum(sku_to_price[s] for s in skus), 2)
        conn.execute(
            "INSERT OR IGNORE INTO transactions (transaction_code, items_json, total_amount) VALUES (?, ?, ?)",
            (f"TX-{idx:04d}", json.dumps(pids), total),
        )

    # Authentic Vijayawada / Andhra recipes for Recipe-Based Product Pairing
    recipes = [
        ("Vijayawada Idli & Sambar Combo", "Andhra", 25, "Steamed soft idlis served with hot drumstick & toor dal sambar.", "Steam idli batter; boil toor dal with drumsticks, tomatoes, tamarind extract, and temper with mustard seeds & curry leaves."),
        ("Crispy Dosa & Groundnut Chutney", "South Indian", 15, "Golden crispy dosa paired with roasted groundnut & green chilli chutney.", "Spread dosa batter on hot tawa with groundnut oil; blend roasted groundnuts, green chillies, and temper with mustard seeds & curry leaves."),
        ("Andhra Tomato Pappu", "Andhra", 25, "Comforting home-style Andhra dal simmered with ripe tomatoes and ghee.", "Pressure-cook toor dal with chopped tomatoes, onions, green chillies, turmeric, and finish with ghee & curry leaf tadka."),
        ("Curd Rice & Gongura Pachadi", "Andhra", 10, "Cooling curd rice paired with tangy Vijayawada gongura pickle and papad.", "Mix cooked Sona Masoori rice with fresh curd, temper with mustard seeds & curry leaves, and serve with gongura pickle."),
        ("Seasonal Mango Milkshake", "Seasonal", 10, "Chilled summer Banganapalli mango milkshake.", "Blend ripe Banganapalli mangoes with chilled Amul milk and sugar."),
        ("Evening Chai & Biscuits Combo", "Snacks", 10, "Strong Andhra home-style milk tea with crispy tea biscuits.", "Boil Assam tea powder with water, Amul milk, and sugar; serve hot with biscuits."),
    ]
    for r in recipes:
        conn.execute(
            "INSERT OR IGNORE INTO recipes (name, cuisine, prep_time_minutes, description, instructions) VALUES (?, ?, ?, ?, ?)",
            r,
        )

    rec_map = {r["name"]: r["id"] for r in conn.execute("SELECT id, name FROM recipes").fetchall()}
    ingredients = [
        (rec_map["Vijayawada Idli & Sambar Combo"], sku_to_id["SKU-REG-IDL01"], 1, "Packet", 0, json.dumps([sku_to_id["SKU-REG-DOS01"]])),
        (rec_map["Vijayawada Idli & Sambar Combo"], sku_to_id["SKU-DAL-TO01"], 0.5, "kg", 0, json.dumps([sku_to_id["SKU-DAL-MO01"]])),
        (rec_map["Vijayawada Idli & Sambar Combo"], sku_to_id["SKU-VEG-DRM01"], 1, "Bunch", 0, "[]"),
        (rec_map["Vijayawada Idli & Sambar Combo"], sku_to_id["SKU-ESS-TAM01"], 0.25, "kg", 0, "[]"),
        (rec_map["Vijayawada Idli & Sambar Combo"], sku_to_id["SKU-VEG-CUR01"], 1, "Bunch", 1, "[]"),

        (rec_map["Crispy Dosa & Groundnut Chutney"], sku_to_id["SKU-REG-DOS01"], 1, "Packet", 0, json.dumps([sku_to_id["SKU-REG-IDL01"]])),
        (rec_map["Crispy Dosa & Groundnut Chutney"], sku_to_id["SKU-ESS-NUT01"], 1, "Packet", 0, "[]"),
        (rec_map["Crispy Dosa & Groundnut Chutney"], sku_to_id["SKU-VEG-CHI01"], 1, "Packet", 0, "[]"),
        (rec_map["Crispy Dosa & Groundnut Chutney"], sku_to_id["SKU-VEG-CUR01"], 1, "Bunch", 0, "[]"),
        (rec_map["Crispy Dosa & Groundnut Chutney"], sku_to_id["SKU-ESS-GNO01"], 1, "L", 1, json.dumps([sku_to_id["SKU-ESS-SFO01"]])),

        (rec_map["Andhra Tomato Pappu"], sku_to_id["SKU-DAL-TO01"], 0.5, "kg", 0, json.dumps([sku_to_id["SKU-DAL-MO01"]])),
        (rec_map["Andhra Tomato Pappu"], sku_to_id["SKU-VEG-TOM01"], 0.5, "kg", 0, "[]"),
        (rec_map["Andhra Tomato Pappu"], sku_to_id["SKU-VEG-ONI01"], 0.25, "kg", 0, "[]"),
        (rec_map["Andhra Tomato Pappu"], sku_to_id["SKU-ESS-TUR01"], 1, "Packet", 0, "[]"),
        (rec_map["Andhra Tomato Pappu"], sku_to_id["SKU-DRY-GHE01"], 1, "Bottle", 1, json.dumps([sku_to_id["SKU-DRY-BUT01"]])),

        (rec_map["Curd Rice & Gongura Pachadi"], sku_to_id["SKU-RICE-SM01"], 1, "kg", 0, json.dumps([sku_to_id["SKU-RICE-BS01"]])),
        (rec_map["Curd Rice & Gongura Pachadi"], sku_to_id["SKU-DRY-CRD01"], 1, "Packet", 0, "[]"),
        (rec_map["Curd Rice & Gongura Pachadi"], sku_to_id["SKU-REG-GON01"], 1, "Bottle", 0, json.dumps([sku_to_id["SKU-REG-AVA01"]])),
        (rec_map["Curd Rice & Gongura Pachadi"], sku_to_id["SKU-REG-PAP01"], 1, "Packet", 1, "[]"),

        (rec_map["Seasonal Mango Milkshake"], sku_to_id["SKU-FRU-MAN01"], 1, "kg", 0, "[]"),
        (rec_map["Seasonal Mango Milkshake"], sku_to_id["SKU-DRY-MLK01"], 1, "L", 0, "[]"),
        (rec_map["Seasonal Mango Milkshake"], sku_to_id["SKU-ESS-SUG01"], 0.5, "kg", 0, json.dumps([sku_to_id["SKU-ESS-JAG01"]])),

        (rec_map["Evening Chai & Biscuits Combo"], sku_to_id["SKU-ESS-TEA01"], 1, "Packet", 0, "[]"),
        (rec_map["Evening Chai & Biscuits Combo"], sku_to_id["SKU-DRY-MLK01"], 1, "L", 0, "[]"),
        (rec_map["Evening Chai & Biscuits Combo"], sku_to_id["SKU-ESS-SUG01"], 0.5, "kg", 0, json.dumps([sku_to_id["SKU-ESS-JAG01"]])),
        (rec_map["Evening Chai & Biscuits Combo"], sku_to_id["SKU-PKG-BIS01"], 1, "Pack", 0, json.dumps([sku_to_id["SKU-PKG-RSK01"]])),
    ]
    for ing in ingredients:
        conn.execute(
            """
            INSERT OR IGNORE INTO recipe_ingredients (
                recipe_id, product_id, quantity_required, unit, is_optional, alternative_product_ids_json
            )
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            ing,
        )
