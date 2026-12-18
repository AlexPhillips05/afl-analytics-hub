"""Player value: a recency-weighted per-game average of one metric over a player's earlier games, shrunk toward a
replacement level. Pure.

Carried across seasons (a player's quality persists). Games as the substitute are not used (a partial game), nor games
with the metric missing; they still get a pre-game value.
"""
from dataclasses import dataclass

import numpy as np
import pandas as pd

SUB = "SUB"
METRICS = ("rating_points", "fantasy_points")


@dataclass(frozen=True)
class ValueSettings:
    metric: str = "rating_points"
    half_life: float = 20.0             # games
    shrink: float = 5.0                 # games' worth of the replacement level
    replacement_quantile: float = 0.3   # replacement level = this quantile of non-sub player-games


def replacement_level(games: pd.DataFrame, metric: str, quantile: float, first: int, last: int) -> float:
    """The `quantile` of `metric` over non-sub player-games in seasons first..last."""
    rows = games[games["season"].between(first, last) & (games["position"] != SUB)]
    return float(rows[metric].dropna().quantile(quantile))


def _track(games: pd.DataFrame, settings: ValueSettings, replacement: float):
    decay = 0.5 ** (1 / settings.half_life)
    k, r = settings.shrink, replacement
    total: dict[str, float] = {}
    weight: dict[str, float] = {}
    pre = np.empty(len(games))
    post = np.empty(len(games))
    for i, (pid, position, x) in enumerate(zip(games["player_id"], games["position"], games[settings.metric])):
        t, w = total.get(pid, 0.0), weight.get(pid, 0.0)
        pre[i] = (t + k * r) / (w + k) if w + k > 0 else r
        if position != SUB and pd.notna(x):
            total[pid] = decay * t + float(x)
            weight[pid] = decay * w + 1.0
            post[i] = (total[pid] + k * r) / (weight[pid] + k)
        else:
            post[i] = pre[i]
    current = {pid: (total[pid] + k * r) / (weight[pid] + k) for pid in total}
    return pre, post, current


def value_track(games: pd.DataFrame, settings: ValueSettings, replacement: float) -> tuple[pd.Series, dict[str, float]]:
    """(each row's pre-game value, indexed like `games`; each player's value after his last game).

    `games` must be in chronological order. value = (weighted sum + shrink * replacement) / (weighted count + shrink),
    each earlier game's weight halving every `half_life` of the player's games. No history: the replacement level.
    """
    pre, _, current = _track(games, settings, replacement)
    return pd.Series(pre, index=games.index), current


def value_after(games: pd.DataFrame, settings: ValueSettings, replacement: float) -> pd.Series:
    """Each row's player value after that row's game (= the pre-game value for sub games and missing metrics)."""
    _, post, _ = _track(games, settings, replacement)
    return pd.Series(post, index=games.index)
