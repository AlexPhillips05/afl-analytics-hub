"""Predicted total points of a game: the league's recent level plus what the two clubs' attack and defence ratings add.

    total = league + b x dev;  league = 2 x league average, dev = expected home + away score - league

The naive forecast is the league level alone, with its own half-life. 2020's short quarters are scaled up. Pure.
"""
import dataclasses
from collections.abc import Mapping, Sequence

import numpy as np
import pandas as pd

from elo.models import MatchResult
from elo.tuning import coordinate_search, scored_mask
from offdef.config import OffDefConfig
from offdef.engine import OffDefEngine
from offdef.tuning import GRIDS_A, with_setting

SHORT_SEASONS = ((2020, 1.25),)     # 16-minute quarters, not 20
GRIDS = {k: v for k, v in GRIDS_A.items() if k not in ("label_pts", "state_pts")}   # home points cancel in a total
GROUND_SHRINK = 20                  # games


@dataclasses.dataclass(frozen=True)
class TotalsFit:
    config: OffDefConfig
    b: float
    naive_half_life: float
    at_grid_edge: tuple[str, ...]


def _engine_frame(matches: Sequence[MatchResult], config: OffDefConfig) -> tuple[pd.DataFrame, OffDefEngine]:
    engine = OffDefEngine(config)
    f = engine.process_matches(matches)
    f["league"] = 2 * f["league_avg"]
    f["dev"] = f["exp_home"] + f["exp_away"] - f["league"]
    f["actual"] = f["home_score"] + f["away_score"]
    return f, engine


def fit_totals(matches: Sequence[MatchResult], first: int, last: int,
               grids: Mapping[str, Sequence[float]] = GRIDS, max_passes: int = 6) -> TotalsFit:
    """Settings by absolute error of the total over scored first..last, then b by least squares on the same games, and
    the naive forecast's own half-life. Games after `last` are never looked at."""
    matches = [m for m in matches if m.season <= last]
    start = OffDefConfig(season_scale=SHORT_SEASONS)

    def error(config: OffDefConfig, column: str | None) -> float:
        f, _ = _engine_frame(matches, config)
        f = f[scored_mask(f, first, last)]
        forecast = f["league"] + (f["dev"] if column else 0.0)
        return float((forecast - f["actual"]).abs().mean())

    found = coordinate_search(lambda c: -error(c, "dev"), start, grids, max_passes=max_passes, setter=with_setting)
    f, _ = _engine_frame(matches, found.best_config)
    f = f[scored_mask(f, first, last)]
    b = float((f["dev"] * (f["actual"] - f["league"])).sum() / (f["dev"] ** 2).sum())
    naive = min(grids["league_half_life"],
                key=lambda h: error(with_setting(start, "league_half_life", h), None))
    return TotalsFit(found.best_config, b, naive, found.at_grid_edge)


class Totals:
    """Pre-game totals for every match (`frame`, in match order) and for unplayed games (`predict`).

    frame: season, round_number, is_final, home_team, away_team, venue, actual, league, dev, total, ground (the ground
    effect from that ground's earlier scored games), naive.
    """

    def __init__(self, fit: TotalsFit, matches: Sequence[MatchResult]):
        self.fit = fit
        f, self._engine = _engine_frame(matches, fit.config)
        f["total"] = f["league"] + fit.b * f["dev"]
        f["venue"] = [m.venue for m in matches]
        naive, _ = _engine_frame(matches, with_setting(fit.config, "league_half_life", fit.naive_half_life))
        f["naive"] = naive["league"]
        scored = scored_mask(f, int(f["season"].min()), int(f["season"].max()))
        self._ground: dict[str, tuple[float, int]] = {}
        ground = np.zeros(len(f))
        for i, (venue, error, counts) in enumerate(zip(f["venue"], f["actual"] - f["total"], scored)):
            ground[i] = self.ground_effect(venue)
            if counts and venue is not None:
                total, n = self._ground.get(venue, (0.0, 0))
                self._ground[venue] = (total + error, n + 1)
        f["ground"] = ground
        self.frame = f[["match_id", "season", "round_number", "is_final", "home_team", "away_team", "venue", "actual",
                        "league", "dev", "total", "ground", "naive"]]

    def ground_effect(self, venue: str | None) -> float:
        total, n = self._ground.get(venue, (0.0, 0))
        return float(total / (n + GROUND_SHRINK))

    def predict(self, home: str, away: str, venue: str | None, season: int, ground: bool = False) -> float:
        p = self._engine.predict(home, away, venue, season)
        league = 2 * p["league_avg"]
        total = league + self.fit.b * (p["exp_home"] + p["exp_away"] - league)
        return float(total + (self.ground_effect(venue) if ground else 0.0))
