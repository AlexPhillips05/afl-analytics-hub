"""Walk-forward cross-validation, feature-group selection and penalty choice for the Brownlow models. Pure."""
from dataclasses import dataclass

import numpy as np
import pandas as pd

from brownlow.evaluate import game_codes
from brownlow.features import CANDIDATE_GROUPS, CORE
from brownlow.ordinal import OrdinalLogit
from brownlow.plackett_luce import PlackettLuce

DEV_FIRST, DEV_LAST = 2012, 2021
VALIDATION_SEASONS = (2015, 2016, 2017, 2018, 2019, 2020, 2021)
HOLDOUT_FIRST, HOLDOUT_LAST = 2022, 2026
# The ordinal baseline chose the smallest value; adding 1e-5 wouldn't flip its z of about -7.9 against Plackett-Luce.
ALPHAS = (0.0001, 0.001, 0.01, 0.1)
DEFAULT_ALPHA = 0.001
# A candidate group must raise the CV mean log-probability per game by more than this (a group that changes nothing,
# such as a constant column, gains only rounding error).
GROUP_MIN_GAIN = 1e-4
MODELS = {"plackett_luce": PlackettLuce, "ordinal": OrdinalLogit}


def arrays(rows: pd.DataFrame, columns: list[str]) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """(X, game codes, votes) for training rows grouped by match."""
    return (rows[columns].to_numpy(dtype=float), game_codes(rows["match_id"]),
            rows["brownlow_votes"].astype(int).to_numpy())


def fit(kind: str, alpha: float, rows: pd.DataFrame, columns: list[str]):
    X, game, votes = arrays(rows, columns)
    return MODELS[kind](alpha=alpha).fit(X, game, votes)


def seasons(rows: pd.DataFrame, first: int, last: int) -> pd.DataFrame:
    return rows[rows["season"].between(first, last)]


def oof_log_probs(kind: str, alpha: float, rows: pd.DataFrame, columns: list[str],
                  val_seasons=VALIDATION_SEASONS) -> np.ndarray:
    """Per-game log-probabilities over the validation seasons, each from a model trained on DEV_FIRST..season-1."""
    out = []
    for season in val_seasons:
        model = fit(kind, alpha, seasons(rows, DEV_FIRST, season - 1), columns)
        out.append(model.log_prob_by_game(*arrays(seasons(rows, season, season), columns)))
    return np.concatenate(out)


@dataclass
class GroupStep:
    group: str
    cv_log_prob: float      # mean per game with this group added
    kept: bool


def select_groups(rows: pd.DataFrame, val_seasons=VALIDATION_SEASONS) -> tuple[list[str], float, list[GroupStep]]:
    """CORE, then each candidate group in order, kept if it raises the Plackett–Luce CV mean log-probability by
    more than GROUP_MIN_GAIN."""
    columns = list(CORE)
    best = float(oof_log_probs("plackett_luce", DEFAULT_ALPHA, rows, columns, val_seasons).mean())
    steps = []
    for group, extra in CANDIDATE_GROUPS.items():
        trial = float(oof_log_probs("plackett_luce", DEFAULT_ALPHA, rows, columns + extra, val_seasons).mean())
        kept = trial > best + GROUP_MIN_GAIN
        steps.append(GroupStep(group, trial, kept))
        if kept:
            columns, best = columns + extra, trial
    return columns, best, steps


def select_alpha(kind: str, rows: pd.DataFrame, columns: list[str],
                 val_seasons=VALIDATION_SEASONS) -> tuple[float, np.ndarray]:
    """The penalty with the best CV mean log-probability, and that penalty's per-game out-of-fold values."""
    best = None
    for alpha in ALPHAS:
        ll = oof_log_probs(kind, alpha, rows, columns, val_seasons)
        if best is None or ll.mean() > best[1].mean():
            best = (alpha, ll)
    return best
