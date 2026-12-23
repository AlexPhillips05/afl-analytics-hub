"""Age adjustment: a multiplier exp(b1 x + b2 x^2), x = age - 25, on expected scores, fitted on replay residuals
(log actual / projected rest-of-season average) and kept only if it beats no adjustment by >= 2 SE. Pure."""
from dataclasses import dataclass

import numpy as np

from fantasy.evaluate import cv_gate

CENTRE_AGE = 25.0


@dataclass(frozen=True)
class AgeCurve:
    b1: float = 0.0
    b2: float = 0.0

    def multiplier(self, age) -> np.ndarray:
        x = np.asarray(age, float) - CENTRE_AGE
        return np.exp(self.b1 * x + self.b2 * x * x)

    def for_players(self, players) -> np.ndarray:
        """The multiplier per row of a players frame (its `age`; missing ages read as 25)."""
        return self.multiplier(players["age"].fillna(CENTRE_AGE).to_numpy())


IDENTITY = AgeCurve()


def fit_age_curve(age, projected, actual, weight) -> AgeCurve:
    """Weighted least squares of log(actual / projected) on [1, x, x^2]; the intercept (overall bias) isn't applied."""
    age, projected, actual, weight = (np.asarray(v, float) for v in (age, projected, actual, weight))
    ok = (projected > 0) & (actual > 0) & np.isfinite(age)
    x = age[ok] - CENTRE_AGE
    X = np.column_stack([np.ones_like(x), x, x * x]) * np.sqrt(weight[ok])[:, None]
    y = np.log(actual[ok] / projected[ok]) * np.sqrt(weight[ok])
    b = np.linalg.lstsq(X, y, rcond=None)[0]
    return AgeCurve(float(b[1]), float(b[2]))


def keep_age_curve(curve: AgeCurve, age, projected, actual) -> bool:
    """The adjusted projection must beat the unadjusted one on MAE by >= 2 SE (paired by row)."""
    projected = np.asarray(projected, float)
    return bool(cv_gate(projected * curve.multiplier(age), projected, np.asarray(actual, float)))

