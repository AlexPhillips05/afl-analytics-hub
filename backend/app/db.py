import os
from collections.abc import Iterator
from pathlib import Path

import psycopg2
from dotenv import load_dotenv

# The project's one secrets file (shared with the pipeline, R and Prisma); see data_pipeline/.env.example.
ENV_FILE = Path(__file__).resolve().parents[2] / "data_pipeline" / ".env"


def database_url(env_var: str = "DATABASE_URL") -> str:
    """Return a connection URL. An already-set environment variable wins over the .env file."""
    load_dotenv(ENV_FILE)  # does not override variables that are already set
    url = os.environ.get(env_var)
    if not url:
        raise RuntimeError(f"{env_var} is not set: add it to {ENV_FILE} (see .env.example)")
    return url


def get_conn() -> Iterator:
    """FastAPI dependency: one read-only connection per request."""
    conn = psycopg2.connect(database_url())
    conn.set_session(readonly=True, autocommit=True)
    try:
        yield conn
    finally:
        conn.close()
