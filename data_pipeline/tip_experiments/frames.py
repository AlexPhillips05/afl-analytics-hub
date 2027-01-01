"""One row per match with everything the experiments use, for one set of Elo settings. Pure."""
from collections.abc import Mapping

import pandas as pd

from elo.config import EloConfig
from elo.engine import SeasonStart
from elo.history import build_history
from elo.models import MatchResult
from layer2.evaluate import TARGET
from tip_experiments.travel import TRAVEL_TERMS


def build_frame(matches: list[MatchResult], config: EloConfig, starts: Mapping[int, SeasonStart] | None,
                lineup_diffs: dict[str, float], travel: pd.DataFrame) -> pd.DataFrame:
    f = build_history(matches, config, starts)
    f["elo_diff"] = f["home_rating_pre"] - f["away_rating_pre"]
    f["vai_diff"] = f["home_vai"] - f["away_vai"]
    f[TARGET] = f["home_score"] - f["away_score"]
    f["lineup_diff"] = f["match_id"].map(lineup_diffs).fillna(0.0).astype(float)
    f["final_vai"] = f["vai_diff"].where(f["is_final"], 0.0)
    for term in TRAVEL_TERMS:
        f[term] = f["match_id"].map(travel[term])
    return f
