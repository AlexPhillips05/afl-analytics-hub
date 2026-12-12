"""Walk-forward cross-validation, feature-group selection and penalty choice for the Brownlow models. Pure."""
from dataclasses import dataclass

import numpy as np
import pandas as pd
from scipy.optimize import minimize_scalar

from brownlow.evaluate import game_codes
from brownlow.features import CANDIDATE_GROUPS, CORE
from brownlow.ordinal import OrdinalLogit
from brownlow.plackett_luce import PlackettLuce, sequence_log_probs
from brownlow.scaling import chosen_rows, game_starts

DEV_FIRST, DEV_LAST = 2012, 2021
VALIDATION_SEASONS = (2015, 2016, 2017, 2018, 2019, 2020, 2021)
HOLDOUT_FIRST, HOLDOUT_LAST = 2022, 2026
# The ordinal baseline chose the smallest value; adding 1e-5 wouldn't flip its z of about -7.9 against Plackett-Luce.
ALPHAS = (0.0001, 0.001, 0.01, 0.1)
DEFAULT_ALPHA = 0.001
# A candidate group must raise the CV mean log-probability per game by more than this (a group that changes nothing,
# such as a constant column, gains only rounding error).
GROUP_MIN_GAIN = 1e-4
# Search range for the temperature that divides Plackett–Luce scores (T > 1 flattens, T < 1 sharpens).
TEMPERATURE_BOUNDS = (0.25, 4.0)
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


def oof_scores(alpha: float, rows: pd.DataFrame, columns: list[str],
               val_seasons=VALIDATION_SEASONS) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Plackett–Luce scores for the validation seasons' rows, each season from a model trained on
    DEV_FIRST..season-1, with their game codes and votes (rows grouped by match).

    The temperature fitted on these scores covers every VALIDATION_SEASONS season, including 2016 and 2020
    (T = 0.990, negligible); it is left so a retrain doesn't change the model."""
    scores, matches, votes = [], [], []
    for season in val_seasons:
        model = fit("plackett_luce", alpha, seasons(rows, DEV_FIRST, season - 1), columns)
        held = seasons(rows, season, season)
        X, _, v = arrays(held, columns)
        scores.append(model.scores(X))
        matches.append(held["match_id"])
        votes.append(v)
    return np.concatenate(scores), game_codes(pd.concat(matches)), np.concatenate(votes)


def fit_temperature(scores: np.ndarray, game: np.ndarray, votes: np.ndarray) -> float:
    """The T maximising mean per-game log-probability of the actual 3-2-1 under scores / T."""
    starts = game_starts(game)
    chosen = chosen_rows(votes, starts)
    result = minimize_scalar(lambda t: -sequence_log_probs(scores / t, starts, chosen).mean(),
                             bounds=TEMPERATURE_BOUNDS, method="bounded")
    return float(result.x)
