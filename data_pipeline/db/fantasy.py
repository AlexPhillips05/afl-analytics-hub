"""raw_afl_lineups (read) and fantasy_estimates: live rows rewritten until their fixture starts, then never changed;
backtest rows replaced together."""
from datetime import datetime

import pandas as pd
from psycopg2.extras import execute_values

from fantasy.estimates import BACKTEST, LIVE, FantasyEstimate
from fantasy.roster import FIXTURE_COLUMNS
from fantasy.scoring import STATS

RAW_LINEUP_COLUMNS = ("provider_id", "season", "round_number", "team", "player_id", "given_name", "surname",
                      "position", "team_status")
ESTIMATE_COLUMNS = ("fixture_id", "player_id", "source", "status", "position", "expected_tog", *STATS,
                    "expected_score", "p10", "p50", "p90", "model_version")
# Five text columns, fourteen numbers, the model version (casts keep VALUES typed when a column is all NULL).
_TEMPLATE = "(" + ", ".join(["%s"] * 5 + ["%s::float8"] * 14 + ["%s"]) + ")"


def _frame(conn, sql: str, columns, params=()) -> pd.DataFrame:
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return pd.DataFrame(cur.fetchall(), columns=list(columns))


def _rows(estimates: list[FantasyEstimate]) -> list[tuple]:
    return [tuple(getattr(e, c) for c in ESTIMATE_COLUMNS) for e in estimates]


def read_raw_lineups(conn) -> pd.DataFrame:
    return _frame(conn, f"SELECT {', '.join(RAW_LINEUP_COLUMNS)} FROM raw_afl_lineups ORDER BY id",
                  RAW_LINEUP_COLUMNS)


def read_fixture_ids(conn) -> set[str]:
    with conn.cursor() as cur:
        cur.execute("SELECT id FROM fixtures")
        return {r[0] for r in cur.fetchall()}


def read_next_round_fixtures(conn, now: datetime) -> pd.DataFrame:
    """The next round's fixtures still to start (the round of the earliest one), with the live tip's home win
    probability (NaN without one): FIXTURE_COLUMNS, in start order."""
    frame = _frame(conn, """
        WITH nxt AS (
            SELECT season, round_number FROM fixtures
            WHERE match_id IS NULL AND start_time > %s ORDER BY start_time, id LIMIT 1
        )
        SELECT f.id, f.season, f.round_number, f.is_final, f.local_date, ht.name, at.name, p.home_win_prob
        FROM fixtures f
        JOIN nxt ON nxt.season = f.season AND nxt.round_number = f.round_number
        JOIN teams ht ON ht.id = f.home_team_id
        JOIN teams at ON at.id = f.away_team_id
        LEFT JOIN predictions p ON p.fixture_id = f.id AND p.source = 'live'
        WHERE f.match_id IS NULL AND f.start_time > %s
        ORDER BY f.start_time, f.id
    """, FIXTURE_COLUMNS, (now, now))
    frame["date"] = pd.to_datetime(frame["date"])
    frame["home_win_prob"] = frame["home_win_prob"].astype(float)
    return frame


def upsert_players(conn, players: pd.DataFrame) -> int:
    """Add players not yet known (debutants named in a lineup); existing players are left as they are."""
    values = list(players[["player_id", "given_name", "surname"]].drop_duplicates("player_id")
                  .itertuples(index=False, name=None))
    if not values:
        return 0
    with conn, conn.cursor() as cur:
        added = execute_values(cur, """
            INSERT INTO players (id, given_name, surname) VALUES %s ON CONFLICT (id) DO NOTHING RETURNING id
        """, values, fetch=True)
    return len(added)


def write_live_estimates(conn, estimates: list[FantasyEstimate], fixture_ids: set[str],
                         now: datetime) -> tuple[int, int]:
    """In one transaction, for `fixture_ids` still to start (start_time > now, no result): delete live rows of players
    not in `estimates`, then insert or rewrite the rest. Started fixtures are never touched.
    An empty `estimates` clears the live rows of the given open fixtures; duplicate (fixture_id, player_id) pairs raise.
    Returns (rows written, rows deleted)."""
    keep = [f"{e.fixture_id}|{e.player_id}" for e in estimates]
    updates = ", ".join(f"{c} = EXCLUDED.{c}" for c in ESTIMATE_COLUMNS[3:])
    with conn, conn.cursor() as cur:
        cur.execute("""
            DELETE FROM fantasy_estimates e USING fixtures f
            WHERE e.fixture_id = f.id AND e.source = %s AND f.start_time > %s AND f.match_id IS NULL
              AND e.fixture_id = ANY(%s) AND (e.fixture_id || '|' || e.player_id) <> ALL(%s::text[])
        """, (LIVE, now, list(fixture_ids), keep))
        deleted = cur.rowcount
        written = []
        if estimates:
            now_sql = cur.mogrify("%s", (now,)).decode()
            written = execute_values(cur, f"""
                INSERT INTO fantasy_estimates ({', '.join(ESTIMATE_COLUMNS)})
                SELECT v.* FROM (VALUES %s) AS v ({', '.join(ESTIMATE_COLUMNS)})
                JOIN fixtures f ON f.id = v.fixture_id
                WHERE f.start_time > {now_sql} AND f.match_id IS NULL
                ON CONFLICT (fixture_id, player_id, source) DO UPDATE SET {updates}, updated_at = now()
                RETURNING fixture_id
            """, _rows(estimates), template=_TEMPLATE, fetch=True)
    return len(written), deleted


def write_named_chances(conn, rows: pd.DataFrame) -> int:
    """Replace the chances of the clubs in `rows` (season, round_number, team, player_id, chance, sheet_round) for the
    sheet's round and every one after it; other clubs' rows are kept, so a club keeps its sheet once its game has
    started. Returns the rows written."""
    if rows.empty:
        return 0
    with conn, conn.cursor() as cur:
        cur.execute("SELECT name, id FROM teams")
        ids = dict(cur.fetchall())
        values = [(int(r.season), int(r.round_number), r.player_id, ids[r.team], float(r.chance), int(r.sheet_round))
                  for r in rows.itertuples(index=False)]
        for season, team in sorted({(v[0], v[3]) for v in values}):
            first = min(v[1] for v in values if (v[0], v[3]) == (season, team))
            cur.execute("DELETE FROM fantasy_named_chances WHERE season = %s AND team_id = %s AND round >= %s",
                        (season, team, first))
        execute_values(cur, "INSERT INTO fantasy_named_chances (season, round, player_id, team_id, chance, "
                            "sheet_round) VALUES %s "
                            "ON CONFLICT (season, round, player_id) DO UPDATE SET team_id = EXCLUDED.team_id, "
                            "chance = EXCLUDED.chance, sheet_round = EXCLUDED.sheet_round", values)
    return len(values)


def replace_backtest_estimates(conn, estimates: list[FantasyEstimate]) -> int:
    """Replace every backtest row (live rows untouched)."""
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM fantasy_estimates WHERE source = %s", (BACKTEST,))
        execute_values(cur, f"INSERT INTO fantasy_estimates ({', '.join(ESTIMATE_COLUMNS)}) VALUES %s",
                       _rows(estimates), template=_TEMPLATE)
    return len(estimates)


def read_top_estimates(conn, fixture_ids: set[str], source: str = LIVE, limit: int = 10) -> list[tuple]:
    """(given name, surname, status, expected score, p10, p90) of the highest projected players in `fixture_ids`."""
    with conn.cursor() as cur:
        cur.execute("""
            SELECT p.given_name, p.surname, e.status, e.expected_score, e.p10, e.p90
            FROM fantasy_estimates e JOIN players p ON p.id = e.player_id
            WHERE e.source = %s AND e.fixture_id = ANY(%s)
            ORDER BY e.expected_score DESC, p.surname LIMIT %s
        """, (source, list(fixture_ids), limit))
        return cur.fetchall()
