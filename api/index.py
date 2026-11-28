"""Vercel entry point: the FastAPI backend as one Python serverless function.

Vercel turns each .py file in this api/ folder into a function and serves the ASGI
object named `app`. vercel.json sends every /api/... request here, so the website
and its API share one domain (no CORS, no extra URL to configure).

This is always the hosted demo, so demo mode is switched on before the app is
imported (app/config.py reads it at import time): the API is read-only and answers
the 20-year statistics from the demo_cache table in Neon (see app/demo/).
"""
import os
import sys
from pathlib import Path

os.environ.setdefault("DEMO_MODE", "1")
# Our code lives in backend/app; make "import app..." work from here.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from fastapi import FastAPI  # noqa: E402 (imports must come after the path setup)

from app.main import app as backend_app  # noqa: E402

# The browser calls /api/grid, /api/replay, ... while our routes are /grid, /replay, ...
# (the same as locally, where Vite strips /api). Mounting under /api strips it here too.
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.mount("/api", backend_app)
