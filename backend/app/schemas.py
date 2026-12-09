"""Pydantic schemas for request validation and typed API responses."""

from datetime import date
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator


# --- Module 1: Grocery Product Management ---
class ProductBase(BaseModel):
    sku: str = Field(..., min_length=2, max_length=64, description="Unique product SKU")
    name: str = Field(..., min_length=2, max_length=120)
    category: str = Field(..., min_length=2, max_length=60)
    unit: str = Field(default="unit", min_length=1, max_length=24)
    unit_price: float = Field(..., ge=0)
    cost_price: float = Field(default=0.0, ge=0)
    reorder_level: int = Field(default=10, ge=0)
    default_shelf_life_days: int = Field(default=14, gt=0, le=3650)
    description: str = Field(default="", max_length=500)


class ProductCreate(ProductBase):
    pass


class ProductUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    category: Optional[str] = Field(default=None, min_length=2, max_length=60)
    unit: Optional[str] = Field(default=None, min_length=1, max_length=24)
    unit_price: Optional[float] = Field(default=None, ge=0)
    cost_price: Optional[float] = Field(default=None, ge=0)
    reorder_level: Optional[int] = Field(default=None, ge=0)
    default_shelf_life_days: Optional[int] = Field(default=None, gt=0, le=3650)
    description: Optional[str] = Field(default=None, max_length=500)


class ProductOut(ProductBase):
    id: int
    total_stock: int = 0
    created_at: str
    updated_at: str


# --- Module 2: Inventory & Batch Management ---
class BatchCreate(BaseModel):
    product_id: int = Field(..., gt=0)
    batch_code: str = Field(..., min_length=2, max_length=64)
    manufacturer_batch_number: str = Field(default="", max_length=64)
    quantity: int = Field(..., gt=0)
    manufacturing_date: Optional[date] = None
    arrival_date: date
    expiry_date: date
    supplier: str = Field(default="Local Supplier", min_length=1, max_length=100)
    cost_per_unit: Optional[float] = Field(default=None, ge=0)
    notes: str = Field(default="", max_length=300)

    @field_validator("expiry_date")
    @classmethod
    def expiry_not_before_arrival(cls, v: date, info: Any) -> date:
        arrival = info.data.get("arrival_date")
        if arrival and v < arrival:
            raise ValueError("expiry_date cannot be earlier than arrival_date")
        mfg = info.data.get("manufacturing_date")
        if mfg and v < mfg:
            raise ValueError("expiry_date cannot be earlier than manufacturing_date")
        return v


class BatchUpdate(BaseModel):
    batch_code: Optional[str] = Field(default=None, min_length=2, max_length=64)
    manufacturer_batch_number: Optional[str] = Field(default=None, max_length=64)
    quantity: Optional[int] = Field(default=None, ge=0)
    manufacturing_date: Optional[date] = None
    arrival_date: Optional[date] = None
    expiry_date: Optional[date] = None
    supplier: Optional[str] = Field(default=None, min_length=1, max_length=100)
    cost_per_unit: Optional[float] = Field(default=None, ge=0)
    notes: Optional[str] = Field(default=None, max_length=300)

    @field_validator("expiry_date")
    @classmethod
    def expiry_not_before_dates(cls, v: Optional[date], info: Any) -> Optional[date]:
        if v is None:
            return v
        arrival = info.data.get("arrival_date")
        if arrival and v < arrival:
            raise ValueError("expiry_date cannot be earlier than arrival_date")
        mfg = info.data.get("manufacturing_date")
        if mfg and v < mfg:
            raise ValueError("expiry_date cannot be earlier than manufacturing_date")
        return v


class BatchAdjust(BaseModel):
    delta: int = Field(..., description="Positive to restock, negative to consume/sell")
    reason: str = Field(default="manual_adjustment", min_length=1, max_length=120)


class BatchOut(BaseModel):
    id: int
    product_id: int
    product_name: str
    product_sku: str
    category: str
    unit: str
    batch_code: str
    manufacturer_batch_number: str = ""
    quantity: int
    initial_quantity: int
    manufacturing_date: Optional[str] = None
    arrival_date: str
    expiry_date: str
    days_until_expiry: int
    urgency_bucket: int
    priority_status: str
    selling_price: float
    purchase_cost: float
    gross_profit_per_unit: Optional[float] = None
    gross_profit_margin_pct: Optional[float] = None
    margin_available: bool = False
    supplier: str
    cost_per_unit: float
    notes: str
    created_at: str


# --- Module 3: Market Basket Analysis ---
class TransactionCreate(BaseModel):
    product_ids: List[int] = Field(..., min_length=1)


class BasketAnalysisParams(BaseModel):
    algorithm: Literal["apriori", "fpgrowth"] = "fpgrowth"
    min_support: float = Field(default=0.15, gt=0.0, le=1.0)
    min_confidence: float = Field(default=0.5, gt=0.0, le=1.0)


# --- Module 4: Recipe-Based Product Pairing & Combo Optimization ---
class RecipeIngredientIn(BaseModel):
    product_id: int = Field(..., gt=0)
    quantity_required: float = Field(default=1.0, gt=0)
    unit: str = Field(default="unit", min_length=1, max_length=24)
    is_optional: bool = False
    alternative_product_ids: List[int] = Field(default_factory=list)


class RecipeCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    cuisine: str = Field(default="General", min_length=2, max_length=60)
    prep_time_minutes: int = Field(default=20, gt=0, le=1440)
    description: str = Field(default="", max_length=500)
    instructions: str = Field(default="", max_length=2000)
    ingredients: List[RecipeIngredientIn] = Field(..., min_length=1)


class RecipeUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    cuisine: Optional[str] = Field(default=None, min_length=2, max_length=60)
    prep_time_minutes: Optional[int] = Field(default=None, gt=0, le=1440)
    description: Optional[str] = Field(default=None, max_length=500)
    instructions: Optional[str] = Field(default=None, max_length=2000)
    ingredients: Optional[List[RecipeIngredientIn]] = Field(default=None, min_length=1)


class ComboGenerateRequest(BaseModel):
    window_days: int = Field(default=3, ge=1, le=30)


class ComboUpdateRequest(BaseModel):
    combo_name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    custom_combo_price: Optional[float] = Field(default=None, gt=0)
    status: Optional[
        Literal["recommended", "pending_approval", "approved", "active", "rejected"]
    ] = None
    notes: Optional[str] = Field(default=None, max_length=500)


# --- Module 6: Combined AI Recommendation Engine ---
class RecommendationQuery(BaseModel):
    product_id: Optional[int] = Field(default=None, gt=0)
    query: Optional[str] = Field(default=None, max_length=300)
    limit: int = Field(default=6, gt=0, le=25)


# --- Module 7: Groq-powered SmartShelf AI Assistant ---
class AssistantRequest(BaseModel):
    message: str = Field(..., min_length=2, max_length=2000)
    include_live_context: bool = True


class AssistantResponse(BaseModel):
    reply: str
    provider: str
    model: str
    used_fallback: bool
    context_snapshot: Dict[str, Any]


# --- Module 8: Agentic AI Workflows ---
class AgentWorkflowRequest(BaseModel):
    workflow: Literal["expiry_rescue", "restock_planner", "wastage_mitigation"]
    threshold_days: int = Field(default=3, ge=0, le=30)
    auto_create_alerts: bool = True


# --- Module 9: Alerts & Notifications ---
class AlertStatusUpdate(BaseModel):
    status: Literal["active", "acknowledged", "resolved"]


# --- Module 11: Authentication & Multi-Store Accounts ---
class AuthRegisterRequest(BaseModel):
    full_name: str = Field(default="", max_length=120)
    store_name: str = Field(..., min_length=2, max_length=120)
    address: str = Field(default="", max_length=250)
    contact_number: str = Field(default="", max_length=32)


class StoreUpdateRequest(BaseModel):
    store_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    address: Optional[str] = Field(default=None, max_length=250)
    contact_number: Optional[str] = Field(default=None, max_length=32)


class UserOut(BaseModel):
    id: int
    firebase_uid: str
    email: str
    full_name: str
    photo_url: str = ""
    created_at: str


class StoreOut(BaseModel):
    id: int
    store_name: str
    address: str = ""
    contact_number: str = ""
    owner_user_id: int
    role: str = "owner"
    is_default: bool = False
    created_at: str


class AuthSessionOut(BaseModel):
    user: UserOut
    store: Optional[StoreOut] = None
    needs_store_setup: bool = False
