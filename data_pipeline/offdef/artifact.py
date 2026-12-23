from dataclasses import dataclass
from pathlib import Path

import joblib

from offdef.config import OffDefConfig


@dataclass
class OffDefModel:
    variant: str                    # "A" (scores) or "B" (+ inside 50s)
    config: OffDefConfig            # live: tuned on 2010-latest
    blend_beta: float               # blend fit's lineup coef / elo coef (reported only; not the probability beta)
    gamma: float                    # od_margin coef / elo coef of the blend fit (reported only)
    coefficients: dict[str, float]  # live margin fit
    intercept: float
    baseline_coefficients: dict[str, float]  # live baseline fit (elo, vai, lineup), for shifted_prob
    baseline_intercept: float
    holdout_config: OffDefConfig    # tuned on 2010-2021: for a 2022+ backtest
    holdout_gamma: float            # od_margin coef / elo coef of the blend fit 2013-2021, Stage A Elo (reported only)
    adopted: bool                   # passed the CV and holdout gates
    trained_seasons: tuple[int, int]


def save(model: OffDefModel, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, path)


def load(path: Path) -> OffDefModel:
    model = joblib.load(path)
    if not isinstance(model, OffDefModel):
        raise TypeError(f"{path} does not contain an OffDefModel")
    return model
