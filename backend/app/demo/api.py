"""GET /demo/status: is this the hosted demo, and how fresh is it? (Read by the frontend.)"""
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.config import DEMO_MODE
from app.db import get_session
from app.demo import store

router = APIRouter(tags=["demo"])


@router.get("/demo/status")
def demo_status(session: Session = Depends(get_session)):
    return {
        "demo_mode": DEMO_MODE,
        # Days whose full rain map the demo keeps; the map offers them as shortcuts.
        "key_days": store.KEY_DAYS,
        # Written by app.demo.refresh after each daily run; None locally.
        "last_run": store.get(session, store.STATUS_KEY),
    }
