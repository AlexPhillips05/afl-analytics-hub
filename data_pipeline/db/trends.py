"""player_trends: live rows replaced per season x after-round (every window), backtest rows replaced together."""
import math

import pandas as pd
from psycopg2.extras import Json, execute_values

TABLE_COLUMNS = ("season", "after_round", "window_games", "source", "player_id", "team_id", "games", "prior_games",
                 "last_round", "games_missed", "season_fp", "recent_fp", "impact", "unusual", "drivers", "measures", "model_version")


def _v(v):
    if v is None or v is pd.NA or (isinstance(v, float) and math.isnan(v)):
        return None
    return v.item() if hasattr(v, "item") else v


def _int(v):
    v = _v(v)
    return None if v is None else int(v)


def _values(rows: pd.DataFrame, source: str, team_ids: dict[str, int], version: str) -> list[tuple]:
    return [(int(r["season"]), int(r["after_round"]), int(r["window"]), source, r["player_id"], team_ids[r["team"]],
             int(r["games"]), int(r["prior_games"]), _int(r["last_round"]), int(r["games_missed"]),
             float(r["season_fantasy_points"]), float(r["recent_fantasy_points"]), _v(r["impact"]), float(r["unusual"]),
             Json(r["drivers"]), Json(r["measures"]), version)
            for r in rows.to_dict("records")]


def replace_trends(conn, rows: pd.DataFrame, source: str, team_ids: dict[str, int], version: str,
                   season: int | None = None, after_round: int | None = None) -> int:
    """Live: give season and after_round (that point's rows, every window, are replaced). Backtest: leave them out
    (every row of the source is replaced)."""
    values = _values(rows, source, team_ids, version)
    with conn, conn.cursor() as cur:
        if season is None:
            cur.execute("DELETE FROM player_trends WHERE source = %s", (source,))
        else:
            cur.execute("DELETE FROM player_trends WHERE source = %s AND season = %s AND after_round = %s",
                        (source, season, after_round))
        if values:
            execute_values(cur, f"INSERT INTO player_trends ({', '.join(TABLE_COLUMNS)}) VALUES %s", values,
                           page_size=5000)
    return len(values)
