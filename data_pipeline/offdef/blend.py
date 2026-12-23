"""Margin and probability of Elo + lineups (+ attack/defence): one linear margin fit. Lineups shift the Elo gap by
beta = lineup coef / elo coef (as in lineups/model.py). od_margin is correlated with elo_diff, so the blend's own
ratio would inflate: its effect on probability is the blend's change in margin, in Elo points per the BASELINE fit
(`shifted_prob`); `gamma` is reported only."""
from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.linear_model import LinearRegression

from layer2.evaluate import TARGET

BASELINE_COLUMNS = ("elo_diff", "vai_diff", "lineup_diff")
OFFDEF_COLUMNS = BASELINE_COLUMNS + ("od_margin",)


@dataclass
class BlendFit:
    estimator: LinearRegression
    columns: tuple[str, ...]

    def coef(self, name: str) -> float:
        return float(self.estimator.coef_[self.columns.index(name)]) if name in self.columns else 0.0

    @property
    def beta(self) -> float:
        return self.coef("lineup_diff") / self.coef("elo_diff")

    @property
    def gamma(self) -> float:
        """od_margin coefficient / elo_diff coefficient of this fit (reported only; probabilities use shifted_prob)."""
        return self.coef("od_margin") / self.coef("elo_diff")

    def margin(self, frame: pd.DataFrame) -> np.ndarray:
        return self.estimator.predict(frame[list(self.columns)].astype(float))

    def prob(self, frame: pd.DataFrame) -> np.ndarray:
        if "od_margin" in self.columns:
            raise ValueError("use shifted_prob for a blend with od_margin")
        gap = (frame["elo_diff"] + frame["vai_diff"]).to_numpy(dtype=float)
        if "lineup_diff" in self.columns:
            gap = gap + self.beta * frame["lineup_diff"].to_numpy(dtype=float)
        return 1 / (1 + 10 ** (-gap / 400))


def shifted_prob(base: BlendFit, blend: BlendFit, frame: pd.DataFrame) -> np.ndarray:
    """The blend's change in predicted margin, converted to Elo points with the baseline's points per Elo, shifts the
    live Elo + lineup gap; with od_margin all zeros it equals base.prob exactly."""
    gap = (frame["elo_diff"] + frame["vai_diff"]).to_numpy(dtype=float)
    gap = gap + base.beta * frame["lineup_diff"].to_numpy(dtype=float)
    gap = gap + (blend.margin(frame) - base.margin(frame)) / base.coef("elo_diff")
    return 1 / (1 + 10 ** (-gap / 400))


def fit_blend(frame: pd.DataFrame, rows, columns: Sequence[str]) -> BlendFit:
    columns = tuple(columns)
    est = LinearRegression().fit(frame.loc[rows, list(columns)].astype(float), frame.loc[rows, TARGET])
    return BlendFit(est, columns)
