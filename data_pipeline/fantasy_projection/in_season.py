"""How fast a projection follows this season's scores (spec 2027-01-02-fantasy-in-season-projections).
The per-game model and the blends after it move too little of the gap between a player's projection and his average so
far; this moves a little more, as the last step. No games this season: no change. Averages are in normal-length points
(2020 scaled up), without low-minutes games (low_minutes.py) or finals. Pure."""
from dataclasses import dataclass

import numpy as np
import pandas as pd

from fantasy.load import quarter_factor

NEXT_LIMITS = (0.8, 1.25)           # as the season model's


@dataclass(frozen=True)
class InSeason:
    share: float          # of the gap, once he has played plenty
    k: float              # games before half of it counts


def move(now, average, games, s: InSeason) -> np.ndarray:
    """`now` moved towards `average` (NaN: left alone) by share x games / (games + k)."""
    now, average, n = (np.asarray(v, float) for v in (now, average, games))
    w = s.share * np.divide(n, n + s.k, out=np.zeros_like(n), where=n > 0)
    return np.where(np.isfinite(average) & (n > 0), now + w * (np.nan_to_num(average) - now), now)


def _counted(games: pd.DataFrame, low: pd.Series) -> pd.Series:
    low = low.reindex(games.index).fillna(False).astype(bool)
    return games["played"].astype(bool) & ~games["is_final"].astype(bool) & ~low


def so_far(games: pd.DataFrame, low: pd.Series, season: int) -> pd.DataFrame:
    """player_id -> in_games, in_average over his counted games of `season` in `games` (played rows up to the day).
    `low`: low_minutes_games() of them."""
    this = games[(games["season"] == season) & _counted(games, low)]
    points = this.groupby("player_id")["fantasy_points"]
    return pd.DataFrame({"in_games": points.size(), "in_average": points.mean() / quarter_factor(season)})


def before_each(games: pd.DataFrame, low: pd.Series) -> pd.DataFrame:
    """so_far() as it stood before each played game, on the index of `games`."""
    g = games.sort_values(["date", "game_key"], kind="stable")
    counted = _counted(g, low)
    points = (g["fantasy_points"] / g["season"].map(quarter_factor)).where(counted, 0.0)
    keys = [g["player_id"], g["season"]]
    n = counted.astype(int).groupby(keys).cumsum() - counted.astype(int)
    total = points.groupby(keys).cumsum() - points
    return pd.DataFrame({"in_games": n, "in_average": (total / n).where(n > 0)}).reindex(games.index)


@dataclass(frozen=True)
class InSeasonBlend:
    """A player adjustment (for_players): `inner`, then the projected average moved towards his average so far."""
    inner: object
    settings: InSeason

    def for_players(self, players: pd.DataFrame) -> np.ndarray:
        multiplier = np.asarray(self.inner.for_players(players), float)
        if "in_average" not in players:
            return multiplier
        now = players["proj_avg"].to_numpy(float) * multiplier
        new = move(now, players["in_average"], players["in_games"], self.settings)
        return multiplier * np.divide(new, now, out=np.ones_like(now), where=np.isfinite(now) & (now > 0))


def next_game_multipliers(expected_score, average, games, s: InSeason, season: int) -> np.ndarray:
    """What to scale each next-game projection of `season` by, within NEXT_LIMITS."""
    e = np.asarray(expected_score, float)
    new = move(e, np.asarray(average, float) * quarter_factor(season), games, s)
    return np.clip(np.divide(new, e, out=np.ones_like(e), where=e > 0), *NEXT_LIMITS)


def row_multipliers(expected_score, rows: pd.DataFrame, form: pd.DataFrame, s: InSeason) -> np.ndarray:
    """next_game_multipliers() per row (season, is_final), live or past. `form`: in_games and in_average before each
    row's game, in the order of `rows`. Finals take none, as the season projections cover home-and-away games only."""
    e, out = np.asarray(expected_score, float), np.ones(len(rows))
    games = form["in_games"].fillna(0).to_numpy(float)
    average = form["in_average"].to_numpy(float)
    home_and_away = ~rows["is_final"].to_numpy(bool)
    for season in rows["season"].unique():
        at = (rows["season"] == season).to_numpy() & home_and_away
        out[at] = next_game_multipliers(e[at], average[at], games[at], s, int(season))
    return out
