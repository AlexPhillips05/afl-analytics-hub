"""Phase 2: choosing the shared β (Elo points per lineup unit inside the engine), its margin line, and the artifact.

β is chosen by mean bits of each β's engine history over training seasons only; the margin line is linear on the
lineup-shifted Elo gap and the venue gap. Walk-forward folds mirror phase 1's (train from 2013, validate 2014-2019 and
2021), so the two phases are compared on the same games.
"""
from dataclasses import dataclass
from pathlib import Path

import joblib
import pandas as pd
from sklearn.linear_model import LinearRegression

from elo.tuning import mean_bits
from layer2.evaluate import TARGET
from layer2.splits import VALIDATION_SEASONS, scored_rows
from lineups.model import TRAIN_FIRST, LineupSettings

BETAS = (0.0, 2.0, 3.0, 4.0, 5.0, 6.0, 8.0, 10.0, 12.0)
MARGIN_COLUMNS = ["elo_diff", "vai_diff"]


def choose_beta(histories: dict[float, pd.DataFrame], first: int, last: int) -> float:
    """The β whose history has the best mean bits on scored seasons first..last (ties: the smaller β)."""
    return max(sorted(histories), key=lambda b: (mean_bits(histories[b], first, last), -b))


def margin_frame(history: pd.DataFrame) -> pd.DataFrame:
    f = history.copy()
    f["elo_diff"] = f["home_rating_pre"] - f["away_rating_pre"] + f["lineup_shift"]
    f["vai_diff"] = f["home_vai"] - f["away_vai"]
    f[TARGET] = f["home_score"] - f["away_score"]
    return f


def fit_margin(frame: pd.DataFrame, rows) -> LinearRegression:
    return LinearRegression().fit(frame.loc[rows, MARGIN_COLUMNS].astype(float), frame.loc[rows, TARGET])


def phase2_out_of_fold(histories: dict[float, pd.DataFrame], val_seasons=VALIDATION_SEASONS) -> pd.DataFrame:
    """Walk-forward: for season s, β by bits on TRAIN_FIRST..s-1, margin line on the same rows of that β's history."""
    parts = []
    for s in val_seasons:
        beta = choose_beta(histories, TRAIN_FIRST, s - 1)
        f = margin_frame(histories[beta])
        train, val = f.index[scored_rows(f, TRAIN_FIRST, s - 1)], f.index[scored_rows(f, s, s)]
        line = fit_margin(f, train)
        parts.append(pd.DataFrame({"margin": line.predict(f.loc[val, MARGIN_COLUMNS].astype(float)),
                                   "prob": f.loc[val, "expected_home_win_prob"].to_numpy(dtype=float),
                                   "beta": beta}, index=val))
    return pd.concat(parts)


@dataclass
class EloLineupModel:
    beta: float                       # live: Elo points per lineup unit, inside the engine (TUNED_CONFIG constants)
    margin: LinearRegression          # live: margin on [elo_diff (lineup-shifted), vai_diff]
    holdout_beta: float               # chosen on 2013-2021 with Stage A constants: for the 2022+ backtest
    holdout_margin: LinearRegression
    adopted: bool
    settings: LineupSettings          # phase 1's lineup settings (deltas are computed with these)
    replacement: float
    trained_seasons: tuple[int, int]


def save(model: EloLineupModel, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, path)


def load(path: Path) -> EloLineupModel:
    model = joblib.load(path)
    if not isinstance(model, EloLineupModel):
        raise TypeError(f"{path} does not contain an EloLineupModel")
    return model
