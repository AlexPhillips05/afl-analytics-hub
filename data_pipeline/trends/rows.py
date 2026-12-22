"""Stored trend rows for one as-of point (every window): measures, impact, unusual and drivers. Pure."""
import pandas as pd

from trends.measures import WINDOWS, measures_json, trend_rows
from trends.model import TrendsModel, score

TREND_FRAME_COLUMNS = ("season", "after_round", "window", "player_id", "team", "games", "prior_games", "last_round",
                       "games_missed", "season_fantasy_points",
                       "recent_fantasy_points", "impact", "unusual", "drivers", "measures")


def point_rows(model: TrendsModel, games: pd.DataFrame, lists: pd.DataFrame, season: int,
               after_round: int) -> pd.DataFrame:
    """Rows for `season` after `after_round` (-1: pre-season, measures from season - 1, each player's club for the new
    season from `lists`; players on no list that season are left out)."""
    preseason = after_round < 0
    parts = []
    for w in WINDOWS:
        rows = trend_rows(games, season, after_round, w)
        if preseason:
            club = lists[lists["season"] == season].drop_duplicates("player_id", keep="last")
            club = club.set_index("player_id")["team"]
            rows = rows[rows["player_id"].isin(club.index)].assign(team=lambda r: r["player_id"].map(club))
        if rows.empty:
            continue
        scored = score(model, rows.reset_index(drop=True), w, preseason)
        parts.append(scored.assign(season=season, after_round=after_round, window=w,
                                   measures=[measures_json(r) for _, r in scored.iterrows()]))
    if not parts:
        return pd.DataFrame(columns=list(TREND_FRAME_COLUMNS))
    return pd.concat(parts, ignore_index=True)[list(TREND_FRAME_COLUMNS)]
