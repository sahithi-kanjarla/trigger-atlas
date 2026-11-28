"""FastAPI application entry point. Run with: uvicorn app.main:app"""
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI, Response
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.api import router
from app.db import engine
from app.demo.api import router as demo_router
from app.insights.api import router as insights_router
from app.insights.api import warm_rules_compare
from app.maps.api import router as maps_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Runs once when the server starts. The 20-year rule comparison takes ~10 s, so we
    start it in a background thread: the API is usable at once, and the result is ready
    (cached) by the time someone opens the Start page."""
    threading.Thread(target=warm_rules_compare, daemon=True).start()
    yield


app = FastAPI(title="Trigger Atlas API", lifespan=lifespan)
# Policies, payouts, review queue and replay live in app/api.py.
app.include_router(router)
# Backtest, neighbour mismatch and rule comparison live in app/insights/api.py.
app.include_router(insights_router)
# Map layers (/grid), one point's weather (/weather) and city search (/places): app/maps/api.py.
app.include_router(maps_router)
# Is this the hosted demo, and when did its daily refresh last run? app/demo/api.py.
app.include_router(demo_router)


@app.get("/health")
def health(response: Response):
    """Report whether the API is running AND can reach the database.

    Returns 200 if both are fine, 503 (Service Unavailable) if the database is unreachable,
    so Docker or a load balancer can tell a broken instance from a healthy one.
    """
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except SQLAlchemyError:
        response.status_code = 503
        return {"status": "degraded", "database": "unreachable"}
    return {"status": "ok", "database": "ok"}
