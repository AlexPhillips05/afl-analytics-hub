"""Each club's list strength going into a season: the lineup baseline its rating ended the last season watching.

The old side, not the new list: lineup_diff already measures the new side against this baseline. Pure.
"""
import pandas as pd

from elo.engine import SeasonStart
from lineups.baseline import current_baselines

FIRST_SEASON = 2013    # player data starts in 2012
AVERAGE = 1500.0


def season_end_baselines(strengths: pd.DataFrame, half_life: float) -> dict[int, dict[str, float]]:
    """season -> club -> baseline after the club's last game up to that season. `strengths` must be chronological."""
    return {int(s): current_baselines(strengths[strengths["season"] <= s], half_life)
            for s in sorted(strengths["season"].unique())}


def season_starts(baselines: dict[int, dict[str, float]], gamma: float, carryover: float,
                  first: int = FIRST_SEASON) -> dict[int, SeasonStart]:
    """Targets for the season after each of `baselines`: 1500 + gamma x (baseline - mean over the clubs)."""
    out = {}
    for season, base in baselines.items():
        if season + 1 < first:
            continue
        mean = sum(base.values()) / len(base)
        out[season + 1] = SeasonStart(carryover, {t: AVERAGE + gamma * (b - mean) for t, b in base.items()})
    return out
