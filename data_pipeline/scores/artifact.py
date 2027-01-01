"""The saved score and range settings, for predict_round.py (live) and seed_backtest.py (to 2021)."""
from dataclasses import dataclass
from pathlib import Path

import joblib

from scores.totals import TotalsFit


@dataclass
class ScoreSettings:
    totals: TotalsFit | None        # None: predicted scores failed their test
    ground: bool                    # add the ground effect
    half_width: float | None        # margin range, points either side; None: range failed, or scaled is used
    width_per_total: float | None   # margin range as a share of the predicted total
    rain: dict[str, float] | None = None   # share of the total taken off per rain band (scores/rain.py); None: no cut


@dataclass
class ScoresModel:
    live: ScoreSettings
    backtest: ScoreSettings         # fitted on seasons to 2021, for the 2022+ backtest
    trained_seasons: tuple[int, int]


def save(model: ScoresModel, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, path)


def load(path: Path) -> ScoresModel:
    model = joblib.load(path)
    if not isinstance(model, ScoresModel):
        raise TypeError(f"{path} does not contain a ScoresModel")
    return model
