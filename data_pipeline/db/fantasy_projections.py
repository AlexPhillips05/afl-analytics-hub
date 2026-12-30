"""fantasy_season_projections (live per round; backtest replaced together), fantasy_round_projections (live,
replaced), and reads of the remaining schedule."""
import math

import pandas as pd
from psycopg2.extras import execute_values

from fantasy_projection.season import SEASON_ROW_COLUMNS

SEASON_TABLE_COLUMNS = ("season", "after_round", "source", "player_id", "team_id", "games_so_far", "avg_so_far",
                        "expected_games_remaining", "expected_rest_avg", "expected_season_avg",
                        "expected_season_total", "season_avg_p10", "season_avg_p90", "season_total_p10",
                        "season_total_p90", "chance_next", "remaining_rounds", "p_avg_100", "simulations", "model_version")


def _v(v):
    if v is None or v is pd.NA or (isinstance(v, float) and math.isnan(v)):
        return None
    return v.item() if hasattr(v, "item") else v


def _season_values(rows: pd.DataFrame, source: str, team_ids: dict[str, int], simulations: int,
                   version: str) -> list[tuple]:
    out = []
    for r in rows.to_dict("records"):
        out.append(tuple(_v(x) for x in (r["season"], r["after_round"], source, r["player_id"], team_ids[r["team"]],
                                         *(r[c] for c in SEASON_ROW_COLUMNS[2:]), simulations, version)))
    return out


def replace_season_projections(conn, season: int, after_round: int, source: str, rows: pd.DataFrame,
                               team_ids: dict[str, int], simulations: int, version: str) -> int:
    values = _season_values(rows.assign(season=season, after_round=after_round), source, team_ids, simulations,
                            version)
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM fantasy_season_projections WHERE season = %s AND after_round = %s AND source = %s",
                    (season, after_round, source))
        if values:
            execute_values(cur, f"INSERT INTO fantasy_season_projections ({', '.join(SEASON_TABLE_COLUMNS)}) "
                                "VALUES %s", values)
    return len(values)


def replace_backtest_projections(conn, rows: pd.DataFrame, team_ids: dict[str, int], simulations: int,
                                 version: str) -> int:
    """Replace every backtest row (rows carry season and after_round)."""
    values = _season_values(rows, "backtest", team_ids, simulations, version)
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM fantasy_season_projections WHERE source = 'backtest'")
        if values:
            execute_values(cur, f"INSERT INTO fantasy_season_projections ({', '.join(SEASON_TABLE_COLUMNS)}) "
                                "VALUES %s", values, page_size=5000)
    return len(values)


def replace_round_projections(conn, season: int, rows: pd.DataFrame, team_ids: dict[str, int]) -> int:
    values = [(season, int(r["round_number"]), r["player_id"], team_ids[r["team"]], _v(r["game_key"]),
               team_ids.get(r["opponent"]) if r["opponent"] else None, float(r["chance"]),
               _v(r["expected_score"]), _v(r["score_sd"])) for r in rows.to_dict("records")]
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM fantasy_round_projections WHERE season = %s", (season,))
        if values:
            execute_values(cur, """
                INSERT INTO fantasy_round_projections (season, round, player_id, team_id, fixture_id, opponent_id,
                                                       chance_of_playing, expected_score, score_sd) VALUES %s
            """, values)
    return len(values)


def read_remaining_schedule(conn, season: int) -> pd.DataFrame:
    """The season's home-and-away fixtures without a result (game_key = fixture id), with the live tip's
    probability."""
    with conn.cursor() as cur:
        cur.execute("""
            SELECT f.id, f.season, f.round_number, f.local_date, ht.name, at.name, p.home_win_prob
            FROM fixtures f JOIN teams ht ON ht.id = f.home_team_id JOIN teams at ON at.id = f.away_team_id
            LEFT JOIN predictions p ON p.fixture_id = f.id AND p.source = 'live'
            WHERE f.season = %s AND NOT f.is_final AND f.match_id IS NULL
            ORDER BY f.start_time, f.id
        """, (season,))
        frame = pd.DataFrame(cur.fetchall(), columns=["game_key", "season", "round_number", "date", "home_team",
                                                      "away_team", "home_win_prob"])
    frame["date"] = pd.to_datetime(frame["date"])
    frame["home_win_prob"] = frame["home_win_prob"].astype(float)
    return frame


def last_completed_round(conn, season: int) -> int:
    """The latest home-and-away round of `season` with a result (-1 before any)."""
    with conn.cursor() as cur:
        cur.execute("SELECT max(round_number) FROM matches WHERE season = %s AND NOT is_final", (season,))
        value = cur.fetchone()[0]
    return -1 if value is None else int(value)
