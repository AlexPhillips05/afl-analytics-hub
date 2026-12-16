"""Club lists, fantasy positions and benchmarks: raw reads, clean writes, and reads for the projection."""
import math

import pandas as pd
from psycopg2.extras import execute_values

RAW_SQUAD_COLUMNS = ("provider_id", "team", "season", "given_name", "surname", "date_of_birth", "draft_year",
                     "debut_year", "afl_position")
RAW_FANTASY_COLUMNS = ("fantasy_id", "given_name", "surname", "squad", "positions", "status", "cost", "proj_avg",
                       "adp", "owned_by", "games_played", "avg_points")
BENCH_ONFIELD_EXCLUDED = ("INT", "SUB", "EMERG")


def _frame(conn, sql: str, columns, params=()) -> pd.DataFrame:
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return pd.DataFrame(cur.fetchall(), columns=list(columns))


def _value(v):
    if v is None or v is pd.NA or (isinstance(v, float) and math.isnan(v)):
        return None
    return v.item() if hasattr(v, "item") else v


def read_raw_squads(conn) -> pd.DataFrame:
    return _frame(conn, f"SELECT {', '.join(RAW_SQUAD_COLUMNS)} FROM raw_afl_squads ORDER BY id", RAW_SQUAD_COLUMNS)


def read_raw_fantasy_players(conn) -> pd.DataFrame:
    return _frame(conn, f"SELECT {', '.join(RAW_FANTASY_COLUMNS)} FROM raw_afl_fantasy_players ORDER BY id",
                  RAW_FANTASY_COLUMNS)


def read_team_ids(conn) -> dict[str, int]:
    with conn.cursor() as cur:
        cur.execute("SELECT name, id FROM teams")
        return dict(cur.fetchall())


def latest_fixtured_season(conn) -> int | None:
    with conn.cursor() as cur:
        cur.execute("SELECT max(season) FROM fixtures")
        return cur.fetchone()[0]


def next_round(conn, season: int) -> int | None:
    """The lowest home-and-away round of `season` with a fixture still to be played."""
    with conn.cursor() as cur:
        cur.execute("SELECT min(round_number) FROM fixtures WHERE season = %s AND NOT is_final AND match_id IS NULL",
                    (season,))
        return cur.fetchone()[0]


def season_started(conn, season: int) -> bool:
    with conn.cursor() as cur:
        cur.execute("SELECT EXISTS (SELECT 1 FROM matches WHERE season = %s)", (season,))
        return bool(cur.fetchone()[0])


def last_on_field_positions(conn, before=None) -> dict[str, str]:
    """Each player's most recent named position that isn't interchange, substitute or emergency.

    `before` (a date) limits it to matches played before that date."""
    with conn.cursor() as cur:
        cur.execute("""
            SELECT DISTINCT ON (pm.player_id) pm.player_id, pm.position
            FROM player_matches pm JOIN matches m ON m.id = pm.match_id
            WHERE pm.position IS NOT NULL AND pm.position <> ALL(%s) AND (%s::date IS NULL OR m.date < %s::date)
            ORDER BY pm.player_id, m.date DESC
        """, (list(BENCH_ONFIELD_EXCLUDED), before, before))
        return dict(cur.fetchall())


def seasons_without_positions(conn, latest_season: int | None) -> list[int]:
    """Seasons with club lists but no fantasy positions, other than the latest fixtured season."""
    with conn.cursor() as cur:
        cur.execute("""
            SELECT DISTINCT season FROM club_lists
            WHERE season NOT IN (SELECT DISTINCT season FROM fantasy_positions)
              AND season IS DISTINCT FROM %s ORDER BY season
        """, (latest_season,))
        return [r[0] for r in cur.fetchall()]


def season_start_date(conn, season: int):
    """Date of the season's first played match (None if none)."""
    with conn.cursor() as cur:
        cur.execute("SELECT min(date) FROM matches WHERE season = %s", (season,))
        return cur.fetchone()[0]


def fetch_times(conn, season: int) -> tuple:
    """(latest AFL Fantasy file fetch, latest squads fetch for `season`); None where there are no rows."""
    with conn.cursor() as cur:
        cur.execute("SELECT max(fetched_at) FROM raw_afl_fantasy_players")
        fantasy = cur.fetchone()[0]
        cur.execute("SELECT max(fetched_at) FROM raw_afl_squads WHERE season = %s", (season,))
        return fantasy, cur.fetchone()[0]


def upsert_player_details(conn, lists: pd.DataFrame) -> int:
    """Insert new players and set every listed player's date of birth, draft and debut year (latest season wins)."""
    latest = lists.sort_values("season").drop_duplicates("player_id", keep="last")
    values = [tuple(_value(v) for v in row) for row in latest[[
        "player_id", "given_name", "surname", "date_of_birth", "draft_year", "debut_year"]].itertuples(index=False)]
    with conn, conn.cursor() as cur:
        execute_values(cur, """
            INSERT INTO players (id, given_name, surname, date_of_birth, draft_year, debut_year) VALUES %s
            ON CONFLICT (id) DO UPDATE SET
                date_of_birth = COALESCE(EXCLUDED.date_of_birth, players.date_of_birth),
                draft_year = COALESCE(EXCLUDED.draft_year, players.draft_year),
                debut_year = COALESCE(EXCLUDED.debut_year, players.debut_year)
        """, values)
    return len(values)


def replace_club_lists(conn, season: int, rows: pd.DataFrame, team_ids: dict[str, int]) -> int:
    unknown = sorted(set(rows["team"]) - set(team_ids))
    if unknown:
        raise ValueError(f"List clubs not in teams: {unknown}")
    values = [(season, team_ids[t], p) for t, p in zip(rows["team"], rows["player_id"])]
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM club_lists WHERE season = %s", (season,))
        if values:
            execute_values(cur, "INSERT INTO club_lists (season, team_id, player_id) VALUES %s", values)
    return len(values)


def latest_positions(conn, season: int) -> dict[str, tuple[list[str], bool]]:
    with conn.cursor() as cur:
        cur.execute("""
            SELECT DISTINCT ON (player_id) player_id, positions, fallback FROM fantasy_positions
            WHERE season = %s ORDER BY player_id, from_round DESC
        """, (season,))
        return {pid: (list(pos), bool(fb)) for pid, pos, fb in cur.fetchall()}


def positions_before(conn, season: int, round_: int) -> dict[str, tuple[list[str], bool]]:
    """Each player's positions in force for `round_` of `season` (the latest row from a round at or before it)."""
    with conn.cursor() as cur:
        cur.execute("""
            SELECT DISTINCT ON (player_id) player_id, positions, fallback FROM fantasy_positions
            WHERE season = %s AND from_round <= %s ORDER BY player_id, from_round DESC
        """, (season, round_))
        return {pid: (list(pos), bool(fb)) for pid, pos, fb in cur.fetchall()}


def read_latest_position_map(conn, season: int) -> dict[str, list[str]]:
    return {pid: pos for pid, (pos, _) in latest_positions(conn, season).items()}


def insert_positions(conn, season: int, from_round: int, rows: pd.DataFrame) -> int:
    values = [(season, from_round, r.player_id, list(r.positions), bool(r.fallback))
              for r in rows.itertuples(index=False)]
    if not values:
        return 0
    with conn, conn.cursor() as cur:
        execute_values(cur, """
            INSERT INTO fantasy_positions (season, from_round, player_id, positions, fallback) VALUES %s
            ON CONFLICT (season, from_round, player_id)
            DO UPDATE SET positions = EXCLUDED.positions, fallback = EXCLUDED.fallback
        """, values)
    return len(values)


def replace_season_positions(conn, season: int, from_round: int, rows: pd.DataFrame) -> int:
    """Replace every position row of `season` with `rows` at `from_round` (a season with no history worth keeping:
    a past season, or the latest one before it starts)."""
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM fantasy_positions WHERE season = %s", (season,))
    return insert_positions(conn, season, from_round, rows)


def read_position_lists(conn) -> pd.DataFrame:
    """raw_fantasy_position_lists rows (season, after_round, player_name, club, old_positions, positions): pre-season
    articles (after_round -1) and in-season updates, by season, after_round, then as fetched."""
    with conn.cursor() as cur:
        cur.execute("""SELECT season, after_round, player_name, club, old_positions, positions
                       FROM raw_fantasy_position_lists ORDER BY season, after_round, id""")
        return pd.DataFrame(cur.fetchall(), columns=["season", "after_round", "player_name", "club", "old_positions",
                                                     "positions"])


def replace_benchmarks(conn, season: int, round_: int, rows: pd.DataFrame) -> int:
    values = [(season, round_, *(_value(v) for v in r)) for r in rows[[
        "player_id", "proj_avg", "status", "cost", "adp", "owned_by"]].itertuples(index=False)]
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM fantasy_benchmarks WHERE season = %s AND round = %s", (season, round_))
        if values:
            execute_values(cur, """
                INSERT INTO fantasy_benchmarks (season, round, player_id, proj_avg, status, cost, adp, owned_by)
                VALUES %s
            """, values)
    return len(values)


def read_club_lists(conn) -> pd.DataFrame:
    return _frame(conn, """
        SELECT c.season, t.name, c.player_id FROM club_lists c JOIN teams t ON t.id = c.team_id
        ORDER BY c.season, t.name, c.player_id
    """, ("season", "team", "player_id"))


def read_dates_of_birth(conn) -> dict:
    with conn.cursor() as cur:
        cur.execute("SELECT id, date_of_birth FROM players WHERE date_of_birth IS NOT NULL")
        return dict(cur.fetchall())


def read_benchmark_averages(conn, season: int) -> dict[str, float]:
    """AFL Fantasy's projected average per player from the season's latest benchmark snapshot."""
    with conn.cursor() as cur:
        cur.execute("""
            SELECT player_id, proj_avg FROM fantasy_benchmarks
            WHERE season = %(s)s AND proj_avg IS NOT NULL
              AND round = (SELECT max(round) FROM fantasy_benchmarks WHERE season = %(s)s)
        """, {"s": season})
        return {pid: float(v) for pid, v in cur.fetchall()}


def read_player_names(conn) -> dict[str, str]:
    with conn.cursor() as cur:
        cur.execute("SELECT id, given_name || ' ' || surname FROM players")
        return dict(cur.fetchall())
