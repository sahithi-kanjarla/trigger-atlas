"""FastAPI application entry point. Run with: uvicorn app.main:app"""
from fastapi import FastAPI, Response
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.api import router
from app.db import engine

app = FastAPI(title="Trigger Atlas API")
# Policies, payouts, review queue and replay live in app/api.py.
app.include_router(router)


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
