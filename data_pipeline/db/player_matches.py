"""Raw Brownlow inputs (AFL API player stats, coaches votes, AFL Tables votes) and the player_matches table."""
import math

import pandas as pd
from psycopg2.extras import execute_values

from brownlow.load import PLAYER_COLUMNS, PLAYER_STATS

RAW_API_COLUMNS = ("provider_id", "season", "utc_start_time", "home_team", "away_team", "team", "player_id",
                   "given_name", "surname", "position", "captain", "time_on_ground", *PLAYER_STATS)
RAW_COACHES_COLUMNS = ("season", "round_index", "home_team", "away_team", "player_name", "coaches_votes")
AFLTABLES_VOTE_COLUMNS = ("date", "home_team", "away_team", "playing_for", "first_name", "surname", "brownlow_votes")
STORED_COLUMNS = ("match_id", "player_id", "team_id", "position", "captain", "time_on_ground", *PLAYER_STATS,
                  "coaches_votes", "brownlow_votes")


def _frame(conn, sql: str, columns, params=()) -> pd.DataFrame:
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return pd.DataFrame(cur.fetchall(), columns=list(columns))


def read_raw_api_stats(conn) -> pd.DataFrame:
    return _frame(conn, f"SELECT {', '.join(RAW_API_COLUMNS)} FROM raw_afl_player_stats ORDER BY id", RAW_API_COLUMNS)


def read_raw_coaches_votes(conn) -> pd.DataFrame:
    return _frame(conn, f"SELECT {', '.join(RAW_COACHES_COLUMNS)} FROM raw_coaches_votes ORDER BY id",
                  RAW_COACHES_COLUMNS)


def read_afltables_votes(conn, first_season: int) -> pd.DataFrame:
    return _frame(conn, f"SELECT {', '.join(AFLTABLES_VOTE_COLUMNS)} FROM raw_afltables_player_stats "
                        "WHERE season >= %s ORDER BY id", AFLTABLES_VOTE_COLUMNS, (first_season,))


def _value(v):
    if v is None or v is pd.NA or (isinstance(v, float) and math.isnan(v)):
        return None
    if hasattr(v, "item"):          # numpy scalar -> Python
        return v.item()
    return v


def replace_player_matches(conn, frame: pd.DataFrame, team_ids: dict[str, int]) -> int:
    """Upsert players (never deleted: estimates reference them) and replace every player_matches row, in one
    transaction."""
    players = frame.drop_duplicates("player_id", keep="last")[["player_id", "given_name", "surname"]]
    stored = frame.assign(team_id=frame["team"].map(team_ids))
    rows = [tuple(_value(v) for v in row) for row in stored[list(STORED_COLUMNS)].itertuples(index=False)]
    with conn, conn.cursor() as cur:
        execute_values(cur, """
            INSERT INTO players (id, given_name, surname) VALUES %s
            ON CONFLICT (id) DO UPDATE SET given_name = EXCLUDED.given_name, surname = EXCLUDED.surname
        """, list(players.itertuples(index=False, name=None)))
        cur.execute("DELETE FROM player_matches")
        execute_values(cur, f"INSERT INTO player_matches ({', '.join(STORED_COLUMNS)}) VALUES %s", rows)
    return len(rows)


MODEL_COLUMNS = ("match_id", "season", "round_number", "is_final", "date", "team", "is_home", "team_score",
                 "opp_score", "player_id", "given_name", "surname", "position", "captain", "time_on_ground",
                 *PLAYER_STATS, "coaches_votes", "brownlow_votes")


def read_player_matches(conn) -> pd.DataFrame:
    """Every player_matches row with its match and team, grouped by match in chronological order (home team first)."""
    stats = ", ".join(f"pm.{s}" for s in PLAYER_STATS)
    frame = _frame(conn, f"""
        SELECT pm.match_id, m.season, m.round_number, m.is_final, m.date, t.name, pm.team_id = m.home_team_id,
               CASE WHEN pm.team_id = m.home_team_id THEN m.home_goals * 6 + m.home_behinds
                    ELSE m.away_goals * 6 + m.away_behinds END,
               CASE WHEN pm.team_id = m.home_team_id THEN m.away_goals * 6 + m.away_behinds
                    ELSE m.home_goals * 6 + m.home_behinds END,
               pm.player_id, p.given_name, p.surname, pm.position, pm.captain, pm.time_on_ground, {stats},
               pm.coaches_votes, pm.brownlow_votes
        FROM player_matches pm
        JOIN matches m ON m.id = pm.match_id
        JOIN teams t ON t.id = pm.team_id
        JOIN players p ON p.id = pm.player_id
        ORDER BY m.date, m.afltables_game, (pm.team_id = m.home_team_id) DESC, pm.player_id
    """, MODEL_COLUMNS)
    for col in ("coaches_votes", "brownlow_votes"):
        frame[col] = frame[col].astype("Int64")
    return frame
