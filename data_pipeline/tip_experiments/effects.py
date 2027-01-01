"""Effects too rare for the usual bar (travel, home advantage in finals): one long-run fit with robust standard errors,
and adding an effect to the live model as fixed points. Pure."""
from collections.abc import Iterable, Mapping
from dataclasses import dataclass

import numpy as np
import pandas as pd

from layer2.evaluate import TARGET
from lineups.model import LineupFit
from tip_experiments.travel import TRAVEL_TERMS

TERMS = (*TRAVEL_TERMS, "final_vai")
EFFECT_FIRST = 2002     # 2000-2001 warm the ratings up
MIN_EFFECT_Z = 2.5      # four terms are tested at once


@dataclass(frozen=True)
class Effect:
    points: float       # per unit: one side's travel term, or one Elo point of home advantage in finals
    se: float
    games: int

    @property
    def z(self) -> float:
        return self.points / self.se


def fit_effects(frame: pd.DataFrame, rows) -> dict[str, Effect]:
    """Least squares of the margin on elo_diff, vai_diff and the four terms (HC1 standard errors). Plain Elo: lineup
    data starts in 2012."""
    data = frame.loc[rows]
    columns = ["elo_diff", "vai_diff", *TERMS]
    x = np.column_stack([np.ones(len(data)), data[columns].to_numpy(dtype=float)])
    y = data[TARGET].to_numpy(dtype=float)
    bread = np.linalg.pinv(x.T @ x)
    coef = bread @ x.T @ y
    resid = y - x @ coef
    n, k = x.shape
    cov = bread @ (x.T @ (x * resid[:, None] ** 2)) @ bread * n / (n - k)
    se = np.sqrt(np.diag(cov))
    return {t: Effect(float(coef[i]), float(se[i]), int((data[t] != 0).sum()))
            for i, t in enumerate(columns, start=1) if t in TERMS}


def effect_passes(term: str, effect: Effect) -> bool:
    if term in TRAVEL_TERMS:
        return bool(effect.z <= -MIN_EFFECT_Z)
    return bool(abs(effect.z) >= MIN_EFFECT_Z)


def term_points(effects: Mapping[str, Effect], terms: Iterable[str], frame: pd.DataFrame) -> np.ndarray:
    points = np.zeros(len(frame))
    for t in terms:
        points = points + effects[t].points * frame[t].to_numpy(dtype=float)
    return points


def add_points(fit: LineupFit, frame: pd.DataFrame, points: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """(margin, home win probability) of the live model with `points` added to the margin; the Elo gap moves by the same
    points at the margin model's points per Elo."""
    gap = (frame["elo_diff"] + frame["vai_diff"] + fit.beta * frame["lineup_diff"]).to_numpy(dtype=float)
    gap = gap + points / float(fit.estimator.coef_[0])
    return fit.margin(frame) + points, 1 / (1 + 10 ** (-gap / 400))
