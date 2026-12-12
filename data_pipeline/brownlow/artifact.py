"""A fitted Brownlow vote model plus what's needed to use it."""
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd

from brownlow.evaluate import game_codes
from brownlow.plackett_luce import vote_probabilities
from brownlow.scaling import game_starts


@dataclass
class BrownlowModel:
    kind: str                       # "plackett_luce" or "ordinal"
    estimator: Any                  # fitted PlackettLuce or OrdinalLogit
    feature_names: list[str]
    alpha: float
    trained_seasons: tuple[int, int]
    version: str                    # stored on every estimate row
    temperature: float = 1.0        # Plackett–Luce scores are divided by this (fitted in CV); 1.0 for old artifacts

    def predict(self, features: pd.DataFrame) -> np.ndarray:
        """(rows, 3) P(3), P(2), P(1) per player; `features` rows grouped by match."""
        missing = [c for c in self.feature_names if c not in features.columns]
        if missing:
            raise ValueError(f"Missing feature columns: {missing}")
        X = features[self.feature_names].to_numpy(dtype=float)
        game = game_codes(features["match_id"])
        if self.kind == "plackett_luce":
            return vote_probabilities(self.estimator.scores(X) / self.temperature, game_starts(game))
        return self.estimator.predict(X, game)


def save(model: BrownlowModel, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, path)


def load(path: Path) -> BrownlowModel:
    if not path.exists():
        raise FileNotFoundError(f"{path} not found: run data_pipeline/train_brownlow.py first")
    return joblib.load(path)
