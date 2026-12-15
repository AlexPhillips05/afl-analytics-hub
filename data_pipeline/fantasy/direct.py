"""The direct-total rival: fantasy points straight from the features."""
from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBRegressor

from fantasy.features import DIRECT_COLUMNS, matrix

DIRECT_KINDS = ("ridge", "xgboost")


@dataclass
class DirectModel:
    kind: str
    estimator: object

    def predict(self, features: pd.DataFrame) -> np.ndarray:
        return self.estimator.predict(matrix(features, DIRECT_COLUMNS))


def fit_direct(kind: str, rows: pd.DataFrame) -> DirectModel:
    if kind == "ridge":
        estimator = make_pipeline(StandardScaler(), Ridge(alpha=10.0))
    elif kind == "xgboost":
        estimator = XGBRegressor(n_estimators=400, max_depth=5, learning_rate=0.05, subsample=0.8,
                                 min_child_weight=20, tree_method="hist", random_state=0)
    else:
        raise ValueError(f"Unknown direct model kind {kind!r}")
    estimator.fit(matrix(rows, DIRECT_COLUMNS), rows["fantasy_points"].to_numpy(float))
    return DirectModel(kind, estimator)
