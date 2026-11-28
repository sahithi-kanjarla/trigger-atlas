"""App settings, read from environment variables."""
import os


def normalise_db_url(url: str) -> str:
    """Make any Postgres URL use the psycopg (v3) driver we install.

    Hosted databases (Neon, Supabase, Render) hand out URLs like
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

# DEMO_MODE=1 on the hosted demo (Render). It makes the public API read-only (no new
# policies from strangers). Answers that need the big IMD files come from the demo_cache
# table either way: that fallback is used whenever the files are missing (see app/demo/).
DEMO_MODE = os.environ.get("DEMO_MODE", "") == "1"
