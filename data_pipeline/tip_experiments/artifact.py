"""The adopted tip experiments, for the later wiring plan. Nothing reads this yet."""
from dataclasses import dataclass
from pathlib import Path

import joblib


@dataclass
class TipExperimentsModel:
    gamma: float                     # list strength: target = 1500 + gamma x (baseline - mean)
    carryover: float
    finals_k: float
    beta: float                      # live: Elo points per lineup unit
    effects: dict[str, float]        # term -> points of margin per unit, adopted terms only
    holdout_key: tuple[float, float, float]   # chosen on seasons to 2021, for the 2022+ backtest
    holdout_beta: float
    holdout_effects: dict[str, float]
    passed: list[str]
    adopted: bool
    trained_seasons: tuple[int, int]


def save(model: TipExperimentsModel, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, path)


def load(path: Path) -> TipExperimentsModel:
    model = joblib.load(path)
    if not isinstance(model, TipExperimentsModel):
        raise TypeError(f"{path} does not contain a TipExperimentsModel")
    return model
