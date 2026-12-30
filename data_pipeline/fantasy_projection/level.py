"""League level: one number of points added to every projected score so the league's average matches last season's.
The projections' own average can sit under it (2027 pre-season: 63.5 a player against 65.5-67.1), as the age curve and
the ramp-up almost only cut. Tested and not adopted (2026-12-30 spec): it made pre-season projections worse. The live
projection still stops if the two are more than STOP_POINTS apart. Pure."""
import numpy as np
import pandas as pd

from fantasy.load import quarter_factor

LAST_SEASON_ROUNDS = 5     # last season counts as this many rounds once this season has started
WARN_POINTS, STOP_POINTS = 2.0, 5.0


def players_per_club(season: int) -> int:
    """Players a club uses in a game: 22 to 2020, 23 since (a substitute, then a fifth interchange player)."""
    return 22 if season <= 2020 else 23


def target_average(history: pd.DataFrame, season: int) -> float | None:
    """The average score per player per home-and-away game to expect in the rest of `season` (in that season's points):
    last season's points per club per game over this season's players per club, blended with this season's own average
    so far. None without last season's games. `history`: played rows up to the as-of date."""
    ha = history[history["played"].astype(bool) & ~history["is_final"].astype(bool)]
    last, this = ha[ha["season"] == season - 1], ha[ha["season"] == season]
    if last.empty:
        return None
    club = last.groupby(["game_key", "team"])["fantasy_points"].sum().mean() / quarter_factor(season - 1)
    target = club / players_per_club(season) * quarter_factor(season)
    if this.empty:
        return float(target)
    rounds = this["round_number"].nunique()
    now = float(this["fantasy_points"].mean())
    return float((LAST_SEASON_ROUNDS * target + rounds * now) / (LAST_SEASON_ROUNDS + rounds))


def points_to_add(expected: np.ndarray, chance: np.ndarray, target: float) -> float:
    """target - the chance-weighted average of `expected` ((players, slots), NaN: no game); 0 with no games left."""
    weight = np.where(np.isnan(expected), 0.0, chance)
    if weight.sum() <= 0:
        return 0.0
    return float(target - (weight * np.nan_to_num(expected)).sum() / weight.sum())


def check(average: float, target: float) -> str:
    """How far the projections' own league average is from the target: "ok", "warn" (over 2 points) or "stop" (over 5:
    something is broken, nothing should be written)."""
    gap = abs(target - average)
    return "stop" if gap > STOP_POINTS else "warn" if gap > WARN_POINTS else "ok"
