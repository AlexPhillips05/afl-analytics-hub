"""A fitted fantasy model plus what's needed to use it."""
from dataclasses import dataclass
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from fantasy.absences import ruckman_rows
from fantasy.direct import DirectModel
from fantasy.features import FeatureSettings
from fantasy.rates import RateModel
from fantasy.scoring import STATS, fantasy_score
from fantasy.simulate import SimParams, simulate_summary
from fantasy.tog import TogModel, residual_keys

# per_stat: the per-stat counts as they are. direct / baseline: the per-stat counts scaled so they add up to the
# direct model's total / the EWMA baseline (the gate picked that number; the breakdown still adds up).
MODES = ("per_stat", "direct", "baseline")


@dataclass
class RuckModels:
    """A second TOG and per-stat set, with the ruck part, used only for ruckmen (absences.ruckman_rows)."""
    tog: TogModel
    rates: dict[str, RateModel]


@dataclass
class FantasyModel:
    settings: FeatureSettings
    tog: TogModel
    rates: dict[str, RateModel]
    sim: SimParams
    mode: str
    direct: DirectModel | None
    debut_mean: float              # baseline for a player with no earlier game
    trained_seasons: tuple[int, int]
    version: str                   # stored on every estimate row
    ruck: RuckModels | None = None  # none in files from before fit_fantasy_ruck.py

    def _components(self, features: pd.DataFrame) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """(expected TOG, quarter factor, per-stat rates scaled for the mode)."""
        if self.mode not in MODES:
            raise ValueError(f"Unknown mode {self.mode!r}")
        tog = self.tog.predict(features)
        quarter = features["quarter_factor"].to_numpy(float)
        rates = np.column_stack([self.rates[s].predict_rate(features) for s in STATS])
        if self.ruck is not None and (rucks := ruckman_rows(features)).any():
            rows = features[rucks]
            tog[rucks] = self.ruck.tog.predict(rows)
            rates[rucks] = np.column_stack([self.ruck.rates[s].predict_rate(rows) for s in STATS])
        raw = fantasy_score(rates * (tog * quarter)[:, None])
        if self.mode == "per_stat":
            return tog, quarter, rates
        if self.mode == "direct":
            if self.direct is None:
                raise ValueError("direct mode needs a direct model")
            target = np.asarray(self.direct.predict(features), float)
        else:
            target = features["fp_base"].fillna(self.debut_mean).to_numpy(float)
        bad = ~np.isfinite(target)
        if bad.any():
            raise ValueError(f"{int(bad.sum())} rows have a non-finite {self.mode} target")
        # raw <= 0 (only when every rate is 0) leaves the rates unscaled; a zero target legitimately gives zero counts
        scale = np.divide(np.maximum(target, 0.0), raw, out=np.ones_like(raw), where=raw > 0)
        return tog, quarter, rates * scale[:, None]

    def _expected_frame(self, features: pd.DataFrame, tog: np.ndarray, quarter: np.ndarray,
                        rates: np.ndarray) -> pd.DataFrame:
        out = pd.DataFrame(rates * (tog * quarter)[:, None], columns=list(STATS), index=features.index)
        out.insert(0, "expected_tog", tog)
        out["expected_score"] = fantasy_score(out[list(STATS)])
        return out

    def expected(self, features: pd.DataFrame) -> pd.DataFrame:
        return self._expected_frame(features, *self._components(features))

    def predict(self, features: pd.DataFrame, n_draws: int = 5000, seed: int = 0) -> pd.DataFrame:
        tog, quarter, rates = self._components(features)
        out = self._expected_frame(features, tog, quarter, rates)
        pools = [self.tog.residual_pool(k) for k in residual_keys(features)]
        summary = simulate_summary(tog, quarter, rates, pools, features["line"].to_numpy(), self.sim, n_draws, seed)
        for key in ("p10", "p50", "p90"):
            out[key] = summary[key]
        return out


def save(model: FantasyModel, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, path)


def load(path: Path) -> FantasyModel:
    if not path.exists():
        raise FileNotFoundError(f"{path} not found: run data_pipeline/train_fantasy.py first")
    return joblib.load(path)
