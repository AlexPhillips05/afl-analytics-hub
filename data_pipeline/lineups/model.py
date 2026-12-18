"""Lineup model: lineup_diff per game, the fitted shift (beta Elo points per unit), walk-forward folds, the artifact.

Margin: one linear fit on elo_diff, vai_diff and lineup_diff; beta = lineup coefficient / elo_diff coefficient, so the
lineup shift is a shift of the Elo gap. Probability: the Elo engine's logistic on the shifted gap.
"""
from dataclasses import dataclass
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.linear_model import LinearRegression

from layer2.evaluate import TARGET
from layer2.splits import VALIDATION_SEASONS, scored_rows
from lineups.baseline import lineup_diffs, team_deltas
from lineups.strength import match_strengths
from lineups.values import ValueSettings, value_track

TRAIN_FIRST = 2013   # 2012 only warms player values up
LINEUP_COLUMNS = ["elo_diff", "vai_diff", "lineup_diff"]
PLAIN_COLUMNS = ["elo_diff", "vai_diff"]


@dataclass(frozen=True)
class LineupSettings:
    value: ValueSettings
    baseline_half_life: float   # games


def build_deltas(games: pd.DataFrame, settings: LineupSettings, replacement: float) -> pd.DataFrame:
    pre, _ = value_track(games, settings.value, replacement)
    return team_deltas(match_strengths(games, pre), settings.baseline_half_life)


def build_lineup_diff(games: pd.DataFrame, history: pd.DataFrame, settings: LineupSettings,
                      replacement: float) -> pd.Series:
    return lineup_diffs(build_deltas(games, settings, replacement), history)


def _logistic(gap) -> np.ndarray:
    return 1 / (1 + 10 ** (-np.asarray(gap, dtype=float) / 400))


@dataclass
class LineupFit:
    estimator: LinearRegression

    @property
    def points_per_unit(self) -> float:
        return float(self.estimator.coef_[2])

    @property
    def beta(self) -> float:
        return float(self.estimator.coef_[2] / self.estimator.coef_[0])

    def margin(self, frame: pd.DataFrame) -> np.ndarray:
        return self.estimator.predict(frame[LINEUP_COLUMNS].astype(float))

    def prob(self, frame: pd.DataFrame) -> np.ndarray:
        return _logistic(frame["elo_diff"] + frame["vai_diff"] + self.beta * frame["lineup_diff"])


@dataclass
class PlainFit:
    estimator: LinearRegression

    def margin(self, frame: pd.DataFrame) -> np.ndarray:
        return self.estimator.predict(frame[PLAIN_COLUMNS].astype(float))

    def prob(self, frame: pd.DataFrame) -> np.ndarray:
        return frame["expected_home_win_prob"].to_numpy(dtype=float)


def fit_lineup(frame: pd.DataFrame, rows) -> LineupFit:
    return LineupFit(LinearRegression().fit(frame.loc[rows, LINEUP_COLUMNS].astype(float), frame.loc[rows, TARGET]))


def fit_plain(frame: pd.DataFrame, rows) -> PlainFit:
    return PlainFit(LinearRegression().fit(frame.loc[rows, PLAIN_COLUMNS].astype(float), frame.loc[rows, TARGET]))


def folds(frame: pd.DataFrame, val_seasons=VALIDATION_SEASONS) -> list[tuple[int, pd.Index, pd.Index]]:
    """(season, train index, validation index): train on scored TRAIN_FIRST..season-1, validate on season."""
    return [(s, frame.index[scored_rows(frame, TRAIN_FIRST, s - 1)], frame.index[scored_rows(frame, s, s)])
            for s in val_seasons]


def out_of_fold(frame: pd.DataFrame, fold_list) -> pd.DataFrame:
    """Walk-forward predictions of both models, each fold fitted on the same earlier rows."""
    parts = []
    for _season, train, val in fold_list:
        lineup, plain = fit_lineup(frame, train), fit_plain(frame, train)
        v = frame.loc[val]
        parts.append(pd.DataFrame({"lineup_margin": lineup.margin(v), "lineup_prob": lineup.prob(v),
                                   "elo_margin": plain.margin(v), "elo_prob": plain.prob(v)}, index=val))
    return pd.concat(parts)


@dataclass
class LineupModel:
    settings: LineupSettings
    replacement: float              # replacement level, in the metric's units
    beta: float                     # live: Elo points per unit of lineup delta (TUNED_CONFIG Elo, 2013-latest)
    points_per_unit: float          # live: points of margin per unit of lineup delta
    holdout_beta: float             # fit on 2013-2021 with Stage A Elo: for the 2022+ backtest
    adopted: bool                   # passed the CV and holdout gates
    trained_seasons: tuple[int, int]


def save(model: LineupModel, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, path)


def load(path: Path) -> LineupModel:
    model = joblib.load(path)
    if not isinstance(model, LineupModel):
        raise TypeError(f"{path} does not contain a LineupModel")
    return model
