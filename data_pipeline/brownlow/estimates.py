"""Brownlow estimate rows (one per player per game per source) and the choice of games to estimate. Pure."""
from dataclasses import dataclass

import pandas as pd

from brownlow.features import model_rows

LIVE, BACKTEST = "live", "backtest"


@dataclass(frozen=True)
class Estimate:
    fixture_id: str
    player_id: str
    source: str
    p3: float
    p2: float
    p1: float
    expected_votes: float
    model_version: str


def build_estimates(pf: pd.DataFrame, fixture_ids: dict[str, str], source: str,
                    version: str) -> tuple[list[Estimate], list[str]]:
    """Estimates for every row of a probability frame whose match has a fixture; also the match ids without one."""
    missing = sorted(set(pf["match_id"]) - set(fixture_ids))
    rows = [
        Estimate(fixture_ids[r.match_id], r.player_id, source, float(r.p3), float(r.p2), float(r.p1),
                 float(r.expected_votes), version)
        for r in pf.itertuples(index=False) if r.match_id in fixture_ids
    ]
    return rows, missing


def games_to_estimate(features: pd.DataFrame, season: int, fixture_ids: dict[str, str],
                      done_fixtures: set[str]) -> tuple[pd.Series, list[str]]:
    """Rows to estimate live in `season`: home-and-away games with coaches votes, a fixture, and no live rows yet.
    Also the season's home-and-away match ids still awaiting coaches votes."""
    in_season = (features["season"] == season) & ~features["is_final"]
    awaiting = sorted(features.loc[in_season & features["coaches_votes"].isna(), "match_id"].unique())
    fixture = features["match_id"].map(fixture_ids)
    todo = in_season & model_rows(features) & fixture.notna() & ~fixture.isin(done_fixtures)
    return todo, awaiting
