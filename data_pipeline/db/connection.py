import os
from pathlib import Path

import psycopg2
from dotenv import load_dotenv

# One gitignored file holds the connection URLs for Python, R and Prisma (see .env.example).
ENV_FILE = Path(__file__).resolve().parent.parent / ".env"

# The database a DATABASE_URL connection must reach: afl_analytics on the PC, afl_analytics_live on the server (and
# when ./prod.sh runs a command against live). Stops a command meant for one database from writing to the other.
DEFAULT_EXPECTED_DATABASE = "afl_analytics"


def database_url(env_var: str = "DATABASE_URL") -> str:
    """Return a connection URL. An already-set environment variable wins over the .env file."""
    load_dotenv(ENV_FILE)  # does not override variables that are already set
    url = os.environ.get(env_var)
    if not url:
        raise RuntimeError(f"{env_var} is not set: add it to {ENV_FILE} (see .env.example)")
    return url


def expected_database() -> str:
    load_dotenv(ENV_FILE)
    return os.environ.get("EXPECTED_DATABASE") or DEFAULT_EXPECTED_DATABASE


def check_database_name(actual: str, expected: str) -> None:
    if actual != expected:
        raise RuntimeError(
            f"connected to database {actual!r} but EXPECTED_DATABASE is {expected!r}: refusing to continue "
            "(live is reached only through ./prod.sh)")


def connect(url: str | None = None):
    """A connection. With no `url`, DATABASE_URL, guarded by EXPECTED_DATABASE; an explicit `url` (the tests'
    TEST_DATABASE_URL) is not guarded."""
    if url is not None:
        return psycopg2.connect(url)
    conn = psycopg2.connect(database_url())
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT current_database()")
            check_database_name(cur.fetchone()[0], expected_database())
        conn.rollback()   # leave no transaction open (callers manage their own)
    except Exception:
        conn.close()
        raise
    return conn
