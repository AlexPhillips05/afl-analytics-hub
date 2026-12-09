import pandas as pd
from psycopg2.extras import execute_values

from fixture.clean import FixtureGame

RAW_COLUMNS = (
    "id", "provider_id", "season", "round_number", "round_name", "round_abbreviation", "utc_start_time", "status",
    "home_team", "away_team", "venue", "venue_timezone",
)
FIXTURE_COLUMNS = (
    "id", "season", "round_number", "round_name", "is_final", "start_time", "time_confirmed", "local_date",
    "home_team_id", "away_team_id", "venue_id",
)


def read_raw_fixture(conn) -> pd.DataFrame:
    with conn.cursor() as cur:
        cur.execute(f"SELECT {', '.join(RAW_COLUMNS)} FROM raw_afl_fixture ORDER BY utc_start_time, id")
        rows = cur.fetchall()
    return pd.DataFrame(rows, columns=list(RAW_COLUMNS))


def fixture_rows(games: list[FixtureGame], team_ids: dict[str, int], venue_ids: dict[str, int]) -> list[tuple]:
    """One tuple per game, in FIXTURE_COLUMNS order. Pure."""
    return [
        (g.id, g.season, g.round_number, g.round_name, g.is_final, g.start_time, g.time_confirmed, g.local_date,
         team_ids[g.home_team], team_ids[g.away_team], None if g.venue is None else venue_ids[g.venue])
        for g in games
    ]


def upsert_fixtures(conn, games: list[FixtureGame], team_ids: dict[str, int], venue_ids: dict[str, int]) -> int:
    """Insert or update fixtures by id. Never deletes (predictions hang off these rows); match_id is left alone."""
    rows = fixture_rows(games, team_ids, venue_ids)
    updates = ", ".join(f"{c} = EXCLUDED.{c}" for c in FIXTURE_COLUMNS if c != "id")
    with conn, conn.cursor() as cur:
        execute_values(
            cur,
            f"INSERT INTO fixtures ({', '.join(FIXTURE_COLUMNS)}) VALUES %s ON CONFLICT (id) DO UPDATE SET {updates}",
            rows,
        )
    return len(rows)


def link_matches(conn) -> int:
    """Point each unlinked fixture at its played match (same season, teams and local date). Returns links made."""
    with conn, conn.cursor() as cur:
        cur.execute("""
            UPDATE fixtures f SET match_id = m.id
            FROM matches m
            WHERE f.match_id IS NULL
              AND m.season = f.season AND m.home_team_id = f.home_team_id AND m.away_team_id = f.away_team_id
              AND m.date = f.local_date
              AND NOT EXISTS (SELECT 1 FROM fixtures o WHERE o.match_id = m.id)
        """)
        return cur.rowcount


def unlinked_played(conn) -> list[tuple]:
    """Fixtures on or before the latest result's date that still have no match: (id, local_date, home, away)."""
    with conn.cursor() as cur:
        cur.execute("""
            SELECT f.id, f.local_date, ht.name, at.name
            FROM fixtures f
            JOIN teams ht ON ht.id = f.home_team_id
            JOIN teams at ON at.id = f.away_team_id
            WHERE f.match_id IS NULL AND f.local_date <= (SELECT max(date) FROM matches)
            ORDER BY f.start_time
        """)
        return cur.fetchall()
