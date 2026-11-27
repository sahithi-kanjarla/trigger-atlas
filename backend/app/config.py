"""App settings, read from environment variables."""
import os

# Inside Docker, docker-compose.yml sets DATABASE_URL (host "postgres", port 5432).
# The default below is for running Python directly on your PC against the Docker database
# (host "localhost", port 5433).
DATABASE_URL = os.environ.get(
    "DATABASE_URL",
    "postgresql+psycopg://atlas:atlas@localhost:5433/trigger_atlas",
)
