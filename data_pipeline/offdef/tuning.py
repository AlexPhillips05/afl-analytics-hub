import dataclasses
from collections.abc import Mapping, Sequence

import pandas as pd

from elo.models import MatchResult
from elo.tuning import SearchResult, _steps, coordinate_search, scored_mask
from offdef.config import OffDefConfig
from offdef.engine import OffDefEngine, Stats

# Each grid includes the Tier-0 default (checked by tests).
GRIDS_A: dict[str, tuple[float, ...]] = {
    "k_early": _steps(0.05, 0.80, 0.05),
    "k_late": _steps(0.02, 0.40, 0.02),
    "tau": _steps(1, 14, 1),
    "finals_k": _steps(0.0, 0.40, 0.05),
    "carryover": _steps(0.40, 0.95, 0.05),
    "w_shots": _steps(0.0, 1.0, 0.05),
    "league_half_life": (100.0, 200.0, 400.0, 800.0, 1600.0, 3200.0),
    "label_pts": _steps(0, 12, 1),
    "state_pts": _steps(0, 24, 1),
}
GRIDS_B: dict[str, tuple[float, ...]] = {**GRIDS_A, "w_i50": _steps(0.0, 0.50, 0.05)}


def with_setting(config: OffDefConfig, name: str, value: float) -> OffDefConfig:
    return dataclasses.replace(config, **{name: value})


def margin_mae(history: pd.DataFrame, first: int, last: int) -> float:
    """Mean absolute error of od_margin against the scoreboard margin over scored games of first..last."""
    scored = history[scored_mask(history, first, last)]
    return float((scored["od_margin"] - (scored["home_score"] - scored["away_score"])).abs().mean())


def tune(matches: Sequence[MatchResult], stats: Stats | None, start: OffDefConfig,
         grids: Mapping[str, Sequence[float]], first: int, last: int, max_passes: int = 6) -> SearchResult:
    """Coordinate search on od_margin MAE over scored first..last (the engine always runs from the first match)."""
    def evaluate(config: OffDefConfig) -> float:
        if config.w_shots + config.w_i50 > 1 + 1e-9:
            return float("-inf")
        return -margin_mae(OffDefEngine(config).process_matches(matches, stats), first, last)

    return coordinate_search(evaluate, start, grids, max_passes=max_passes, setter=with_setting)
