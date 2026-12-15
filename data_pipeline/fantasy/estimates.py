"""Fantasy estimate rows (one per player per fixture per source). Pure."""
from dataclasses import dataclass

import pandas as pd

from fantasy.roster import status_from_position
from fantasy.scoring import STATS

LIVE, BACKTEST = "live", "backtest"


@dataclass(frozen=True)
class FantasyEstimate:
    fixture_id: str
    player_id: str
    source: str
    status: str
    position: str | None
    expected_tog: float
    kicks: float
    handballs: float
    marks: float
    tackles: float
    frees_for: float
    frees_against: float
    hitouts: float
    goals: float
    behinds: float
    expected_score: float
    p10: float
    p50: float
    p90: float
    model_version: str


def build_estimates(rows: pd.DataFrame, predictions: pd.DataFrame, source: str,
                    version: str) -> list[FantasyEstimate]:
    """rows (fixture_id, player_id, status, position) and FantasyModel.predict output with the same index."""
    out = []
    for idx, r in rows.iterrows():
        p = predictions.loc[idx]
        position = r["position"] if isinstance(r["position"], str) else None
        out.append(FantasyEstimate(r["fixture_id"], r["player_id"], source, r["status"], position,
                                   float(p["expected_tog"]), *(float(p[s]) for s in STATS),
                                   float(p["expected_score"]), float(p["p10"]), float(p["p50"]), float(p["p90"]),
                                   version))
    return out


def backtest_status(position) -> str:
    """A played game's status from its named position, as Friday's final team would have shown it."""
    return status_from_position(position, final=True)
