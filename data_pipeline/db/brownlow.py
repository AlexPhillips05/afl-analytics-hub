"""brownlow_estimates: backtest rows (replaced together) and live rows (written once, never changed)."""
from psycopg2.extras import execute_values

from brownlow.estimates import BACKTEST, LIVE, Estimate

ESTIMATE_COLUMNS = ("fixture_id", "player_id", "source", "p3", "p2", "p1", "expected_votes", "model_version")


def _rows(estimates: list[Estimate]) -> list[tuple]:
    return [(e.fixture_id, e.player_id, e.source, e.p3, e.p2, e.p1, e.expected_votes, e.model_version)
            for e in estimates]


def fixture_ids_by_match(conn) -> dict[str, str]:
    """match id -> fixture id for every played fixture."""
    with conn.cursor() as cur:
        cur.execute("SELECT match_id, id FROM fixtures WHERE match_id IS NOT NULL")
        return dict(cur.fetchall())


def replace_backtest_estimates(conn, estimates: list[Estimate]) -> int:
    """Replace every backtest row (live rows untouched)."""
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM brownlow_estimates WHERE source = %s", (BACKTEST,))
        execute_values(cur, f"INSERT INTO brownlow_estimates ({', '.join(ESTIMATE_COLUMNS)}) VALUES %s",
                       _rows(estimates))
    return len(estimates)


def insert_live_estimates(conn, estimates: list[Estimate]) -> int:
    """Insert live rows; an existing row is never changed (locked on write). Returns rows inserted."""
    with conn, conn.cursor() as cur:
        inserted = execute_values(cur, f"""
            INSERT INTO brownlow_estimates ({', '.join(ESTIMATE_COLUMNS)}) VALUES %s
            ON CONFLICT (fixture_id, player_id, source) DO NOTHING
            RETURNING fixture_id
        """, _rows(estimates), fetch=True)
    return len(inserted)


def live_fixture_ids(conn, season: int) -> set[str]:
    """Fixtures of a season that already have live estimates."""
    with conn.cursor() as cur:
        cur.execute("""
            SELECT DISTINCT e.fixture_id FROM brownlow_estimates e JOIN fixtures f ON f.id = e.fixture_id
            WHERE e.source = %s AND f.season = %s
        """, (LIVE, season))
        return {r[0] for r in cur.fetchall()}


def read_leaderboard(conn, season: int, source: str = LIVE, limit: int = 20) -> list[tuple]:
    """(given name, surname, games, expected votes) for a season's top players by expected votes."""
    with conn.cursor() as cur:
        cur.execute("""
            SELECT p.given_name, p.surname, COUNT(*), SUM(e.expected_votes)
            FROM brownlow_estimates e
            JOIN fixtures f ON f.id = e.fixture_id
            JOIN players p ON p.id = e.player_id
            WHERE e.source = %s AND f.season = %s
            GROUP BY p.id, p.given_name, p.surname
            ORDER BY SUM(e.expected_votes) DESC, p.surname
            LIMIT %s
        """, (source, season, limit))
        return cur.fetchall()
