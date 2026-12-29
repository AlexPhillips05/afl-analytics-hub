"""Per-stat count models: count ~ Poisson(exposure x rate), exposure = TOG x quarter factor. They predict the rate."""
from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.linear_model import PoissonRegressor
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBRegressor

from fantasy.features import matrix, rate_columns

STAT_KINDS = ("glm", "xgboost")


@dataclass
class RateModel:
    stat: str
    kind: str
    estimator: object
    parts: tuple[str, ...] = ()

    def predict_rate(self, features: pd.DataFrame) -> np.ndarray:
        X = matrix(features, rate_columns(self.stat, self.parts))
        if self.kind == "glm":
            return self.estimator.predict(X)
        # Explicit zero margin: without it XGBoost adds its auto base_score (the mean count) to the rate.
        return self.estimator.predict(X, base_margin=np.zeros(len(X)))


def fit_rate(stat: str, kind: str, rows: pd.DataFrame, parts=()) -> RateModel:
    X = matrix(rows, rate_columns(stat, parts))
    exposure = rows["exposure"].to_numpy(float)
    y = rows[stat].to_numpy(float)
    if kind == "glm":
        # Poisson on count / exposure weighted by exposure = Poisson on count with a log(exposure) offset.
        estimator = make_pipeline(StandardScaler(), PoissonRegressor(alpha=1e-4, max_iter=1000))
        estimator.fit(X, y / exposure, poissonregressor__sample_weight=exposure)
    elif kind == "xgboost":
        estimator = XGBRegressor(objective="count:poisson", n_estimators=300, max_depth=4, learning_rate=0.05,
                                 subsample=0.8, min_child_weight=20, tree_method="hist", random_state=0)
        estimator.fit(X, y, base_margin=np.log(exposure))
    else:
        raise ValueError(f"Unknown rate model kind {kind!r}")
    return RateModel(stat, kind, estimator, tuple(parts))
