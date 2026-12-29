"""Expected time on ground (TOG, %) and the residuals that give its spread in simulation."""
from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBRegressor

from fantasy.features import matrix, tog_columns

TOG_KINDS = ("ridge", "xgboost")
RESIDUALS_KEPT = 5000      # per status x era


def make_tog_estimator(kind: str):
    if kind == "ridge":
        return make_pipeline(StandardScaler(), Ridge(alpha=1.0))
    if kind == "xgboost":
        return XGBRegressor(n_estimators=300, max_depth=4, learning_rate=0.05, subsample=0.8, min_child_weight=20,
                            tree_method="hist", random_state=0)
    raise ValueError(f"Unknown TOG model kind {kind!r}")


def residual_keys(features: pd.DataFrame) -> pd.Series:
    """'status|era': status field / bench (incl. emergencies) / sub; era 0 / 1 / 2 (see load.bench_era)."""
    status = np.where(features["is_sub"] > 0, "sub",
                      np.where((features["is_bench"] > 0) | (features["is_emergency"] > 0), "bench", "field"))
    era = np.where(features["era_five"] > 0, 2, np.where(features["era_sub"] > 0, 1, 0))
    return pd.Series([f"{s}|{e}" for s, e in zip(status, era)], index=features.index)


@dataclass
class TogModel:
    kind: str
    estimator: object
    residuals: dict[str, np.ndarray]
    parts: tuple[str, ...] = ()

    def predict(self, features: pd.DataFrame) -> np.ndarray:
        return np.clip(self.estimator.predict(matrix(features, tog_columns(self.parts))), 1.0, 100.0)

    def residual_pool(self, key: str) -> np.ndarray:
        """Residuals for a status x era; an unseen pair uses the same status in any era, else everything."""
        if key in self.residuals:
            return self.residuals[key]
        status = key.split("|")[0]
        same = [v for k, v in self.residuals.items() if k.startswith(status + "|")]
        return np.concatenate(same or list(self.residuals.values()))


def residual_pools(resid: np.ndarray, keys: np.ndarray, seed: int = 0) -> dict[str, np.ndarray]:
    """Residuals per status|era key, at most RESIDUALS_KEPT each (seeded sample)."""
    rng = np.random.default_rng(seed)
    pools = {}
    for key in np.unique(keys):
        r = resid[keys == key]
        pools[str(key)] = rng.choice(r, RESIDUALS_KEPT, replace=False) if len(r) > RESIDUALS_KEPT else r
    return pools


def with_residuals(model: TogModel, resid, keys, seed: int = 0) -> TogModel:
    """The same TOG model with its residual pools rebuilt from other (e.g. out-of-fold) residuals."""
    pools = residual_pools(np.asarray(resid, float), np.asarray(keys), seed)
    return TogModel(model.kind, model.estimator, pools, model.parts)


def fit_tog(kind: str, rows: pd.DataFrame, seed: int = 0, parts=()) -> TogModel:
    X = matrix(rows, tog_columns(parts))
    y = rows["time_on_ground"].to_numpy(float)
    estimator = make_tog_estimator(kind)
    estimator.fit(X, y)
    resid = y - np.clip(estimator.predict(X), 1.0, 100.0)
    return TogModel(kind, estimator, residual_pools(resid, residual_keys(rows).to_numpy(), seed), tuple(parts))
