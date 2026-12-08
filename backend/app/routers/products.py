"""Module 1: Grocery Product Management routes."""

import sqlite3
from typing import List, Optional

from fastapi import APIRouter, Depends, Query, status

from app.deps import get_db
from app.schemas import ProductCreate, ProductOut, ProductUpdate
from app.services import product_service

router = APIRouter(prefix="/api/products", tags=["Products"])


@router.get("", response_model=List[ProductOut])
def list_products(
    category: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    conn: sqlite3.Connection = Depends(get_db),
) -> list:
    return product_service.list_products(conn, category=category, search=search)


@router.get("/{product_id}", response_model=ProductOut)
def get_product(product_id: int, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    return product_service.get_product(conn, product_id)


@router.post("", response_model=ProductOut, status_code=status.HTTP_201_CREATED)
def create_product(payload: ProductCreate, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    return product_service.create_product(conn, payload)


@router.put("/{product_id}", response_model=ProductOut)
def update_product(
    product_id: int,
    payload: ProductUpdate,
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return product_service.update_product(conn, product_id, payload)


@router.delete("/{product_id}")
def delete_product(product_id: int, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    return product_service.delete_product(conn, product_id)
