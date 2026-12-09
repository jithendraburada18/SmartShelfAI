"""SmartShelf AI FastAPI application entrypoint."""

from contextlib import asynccontextmanager
import sqlite3

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.database import init_db
from app.routers import (
    agents,
    alerts,
    assistant,
    auth,
    expiry,
    health,
    inventory,
    mba,
    products,
    recipes,
    recommendations,
    reports,
)


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db(seed=True)
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="SmartShelf AI Grocery Inventory, Expiry, Market Basket & Generative AI Platform",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"],
        allow_headers=["*"],
        expose_headers=["Content-Disposition"],
        max_age=600,
    )

    @app.exception_handler(sqlite3.IntegrityError)
    async def sqlite_integrity_handler(_: Request, exc: sqlite3.IntegrityError) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={"detail": f"Database constraint error: {exc}"},
        )

    for router in (
        health.router,
        auth.router,
        products.router,
        inventory.router,
        mba.router,
        recipes.router,
        expiry.router,
        recommendations.router,
        assistant.router,
        agents.router,
        alerts.router,
        reports.router,
    ):
        app.include_router(router)

    return app


app = create_app()
