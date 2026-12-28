"""The direct-total rival: fantasy points straight from the features."""
from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBRegressor

from fantasy.features import direct_columns, matrix

DIRECT_KINDS = ("ridge", "xgboost")


@dataclass
class DirectModel:
    kind: str
    estimator: object
    parts: tuple[str, ...] = ()

    def predict(self, features: pd.DataFrame) -> np.ndarray:
        return self.estimator.predict(matrix(features, direct_columns(self.parts)))


def fit_direct(kind: str, rows: pd.DataFrame, parts=()) -> DirectModel:
    if kind == "ridge":
        estimator = make_pipeline(StandardScaler(), Ridge(alpha=10.0))
    elif kind == "xgboost":
        estimator = XGBRegressor(n_estimators=400, max_depth=5, learning_rate=0.05, subsample=0.8,
                                 min_child_weight=20, tree_method="hist", random_state=0)
    else:
        raise ValueError(f"Unknown direct model kind {kind!r}")
    estimator.fit(matrix(rows, direct_columns(parts)), rows["fantasy_points"].to_numpy(float))
    return DirectModel(kind, estimator, tuple(parts))
