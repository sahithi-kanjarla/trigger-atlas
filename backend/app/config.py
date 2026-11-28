"""App settings, read from environment variables."""
import os


def normalise_db_url(url: str) -> str:
    """Make any Postgres URL use the psycopg (v3) driver we install.

    Hosted databases (Neon, Supabase) hand out URLs like
    "postgresql://user:pw@host/db?sslmode=require". SQLAlchemy reads a bare
    "postgresql://" as "use psycopg2", which we don't install, so we add "+psycopg".
    """
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


# Inside Docker, docker-compose.yml sets DATABASE_URL (host "postgres", port 5432).
# The default below is for running Python directly on your PC against the Docker database
# (host "localhost", port 5433).
DATABASE_URL = normalise_db_url(os.environ.get(
    "DATABASE_URL",
    "postgresql+psycopg://atlas:atlas@localhost:5433/trigger_atlas",
))

# DEMO_MODE=1 on the hosted demo (Vercel). It makes the public API read-only (no new
# policies from strangers), and the insights endpoints answer from the demo_cache table
# instead of computing from the big IMD files, which the demo doesn't have (see app/demo/).
# Code reads it as config.DEMO_MODE (not "from app.config import DEMO_MODE"), so tests
# can switch it on with monkeypatch.setattr(config, "DEMO_MODE", True).
DEMO_MODE = os.environ.get("DEMO_MODE", "") == "1"
