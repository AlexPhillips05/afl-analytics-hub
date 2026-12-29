# data_pipeline/fantasy_projection/development.py
"""Pre-season development adjustment (spec 5), in place of the age curve: a log multiplier on every remaining game's
expected score (and SD)

    d = a[age band, established] + (w0 + w1 (age - 22)) f,   f = log((last 5 + K) / (last season avg + K))
    multiplier = exp(fade d),   fade = 1 / (1 + games this season / G)

established: 10+ home-and-away games across the last two seasons; f = 0 without 5 games last season. Fitted on the
season replay's out-of-sample residuals (log actual / projected rest-of-season average) and centred so the pre-season
fit rows have no overall level shift. Not adopted (2026-12-22): nothing runs the fit or gate now; they are kept as the
record of that test. Pure."""
from dataclasses import dataclass

import numpy as np
import pandas as pd

from fantasy.evaluate import MIN_Z, paired_diff

ESTABLISHED_GAMES = 10
FORM_GAMES = 5
FORM_K = 10.0
W_CENTRE = 22.0
DEFAULT_AGE = 25.0
EDGES = (22.0, 24.0, 27.0, 30.0, 32.0)
BAND_LABELS = ("<=21", "22-23", "24-26", "27-29", "30-31", "32+")
N_CELLS = 2 * len(BAND_LABELS)


def _age(age) -> np.ndarray:
    return np.nan_to_num(np.asarray(age, float), nan=DEFAULT_AGE)


def age_band(age) -> np.ndarray:
    return np.searchsorted(EDGES, _age(age), side="right")


def development_features(history: pd.DataFrame, season: int) -> pd.DataFrame:
    """player_id, established, form_gap from the played home-and-away games of the two seasons before `season`."""
    h = history[history["played"].astype(bool) & ~history["is_final"].astype(bool)]
    two = h[h["season"].between(season - 2, season - 1)].groupby("player_id").size()
    last = h[h["season"] == season - 1].sort_values("date", kind="stable")
    grouped = last.groupby("player_id")["fantasy_points"]
    avg, count = grouped.mean(), grouped.size()
    tail = last.groupby("player_id").tail(FORM_GAMES).groupby("player_id")["fantasy_points"].mean()
    ids = two.index.union(avg.index)
    gap = np.log((tail.reindex(ids) + FORM_K) / (avg.reindex(ids) + FORM_K))
    gap = gap.where(count.reindex(ids).fillna(0) >= FORM_GAMES, 0.0).fillna(0.0)
    return pd.DataFrame({"player_id": ids, "established": (two.reindex(ids).fillna(0) >= ESTABLISHED_GAMES).to_numpy(),
                         "form_gap": gap.to_numpy(float)})


@dataclass(frozen=True)
class Development:
    a: tuple[tuple[float, float], ...]      # per age band: (fringe, established), log scale
    w0: float = 0.0
    w1: float = 0.0
    fade_games: float = 6.0

    def log_effect(self, age, established, form_gap) -> np.ndarray:
        cells = np.asarray(self.a, float)[age_band(age), np.asarray(established, bool).astype(int)]
        return cells + (self.w0 + self.w1 * (_age(age) - W_CENTRE)) * np.asarray(form_gap, float)

    def fade(self, games_so_far) -> np.ndarray:
        return 1.0 / (1.0 + np.asarray(games_so_far, float) / self.fade_games)

    def for_players(self, players: pd.DataFrame) -> np.ndarray:
        d = self.log_effect(players["age"], players["established"].fillna(False).astype(bool),
                            players["form_gap"].fillna(0.0))
        return np.exp(self.fade(players["games_so_far"]) * d)


FADE_GRID = (3.0, 6.0, 12.0)
RIDGE_GRID = (0.0, 0.01, 0.1, 1.0)
LATE_ROUND = 7       # gate: rows from this after-round on must be no worse than the age curve (within 1 SE)


def _cells(frame: pd.DataFrame) -> np.ndarray:
    return age_band(frame["age"]) * 2 + frame["established"].astype(bool).to_numpy().astype(int)


def design(frame: pd.DataFrame, fade_games: float) -> np.ndarray:
    """(rows, N_CELLS + 2): fade x one-hot(age band, established), fade x f, fade x f x (age - 22)."""
    fade = 1.0 / (1.0 + frame["games_so_far"].to_numpy(float) / fade_games)
    f = frame["form_gap"].to_numpy(float)
    x = np.zeros((len(frame), N_CELLS + 2))
    x[np.arange(len(frame)), _cells(frame)] = fade
    x[:, N_CELLS] = fade * f
    x[:, N_CELLS + 1] = fade * f * (_age(frame["age"]) - W_CENTRE)
    return x


def _target(frame: pd.DataFrame):
    ok = ((frame["projected"] > 0) & (frame["actual"] > 0)).to_numpy()
    fr = frame[ok]
    return fr, np.log(fr["actual"].to_numpy(float) / fr["projected"].to_numpy(float)), fr["rest_games"].to_numpy(float)


def fit_development(frame: pd.DataFrame, fade_games: float, ridge: float) -> Development:
    """Weighted least squares (weights: rest games) of log(actual / projected) on the design; the two form weights
    are shrunk towards 0 by ridge x total weight. The cells are then centred so the weighted mean effect on the
    pre-season rows is 0 (no overall level, as the age curve)."""
    fr, y, w = _target(frame)
    x = design(fr, fade_games)
    penalty = np.zeros(N_CELLS + 2)
    penalty[N_CELLS:] = ridge * w.sum()
    b = np.linalg.lstsq(x.T @ (x * w[:, None]) + np.diag(penalty), x.T @ (w * y), rcond=None)[0]
    a = b[:N_CELLS].copy()
    pre = fr["after_round"].to_numpy() < 0
    # centre the full pre-season effect (cell + late-form term), so no overall level shift; no pre-season rows: nothing centred
    if pre.any():
        full = a[_cells(fr)] + (b[N_CELLS] + b[N_CELLS + 1] * (_age(fr["age"]) - W_CENTRE)) * fr["form_gap"].to_numpy(float)
        a -= np.average(full[pre], weights=w[pre])
    return Development(tuple(map(tuple, a.reshape(-1, 2))), float(b[N_CELLS]), float(b[N_CELLS + 1]),
                       float(fade_games))


def choose_development(frame: pd.DataFrame) -> tuple[Development, dict]:
    """(G, ridge) by leave-one-season-out weighted squared error of the log residual (each held-out season's own
    level removed), then the fit on every season of `frame` with them."""
    seasons = sorted(frame["season"].unique())
    grid = {}
    for g in FADE_GRID:
        for r in RIDGE_GRID:
            err = 0.0
            for s in seasons:
                dev = fit_development(frame[frame["season"] != s], g, r)
                te, y, w = _target(frame[frame["season"] == s])
                if len(te) == 0:
                    continue
                resid = y - dev.fade(te["games_so_far"]) * dev.log_effect(te["age"], te["established"], te["form_gap"])
                resid -= np.average(resid, weights=w)
                err += float((w * resid ** 2).sum())
            grid[f"{g}/{r}"] = err
    best = min(grid, key=grid.get)
    g, r = (float(v) for v in best.split("/"))
    return fit_development(frame, g, r), {"grid": grid, "chosen": best}


def gate_development(dev: Development, age_curve, frame: pd.DataFrame) -> tuple[bool, dict]:
    """On `frame` (the gate seasons): rest-of-season average MAE of projected x dev against projected x the age curve.
    Pre-season to round 6 must improve by >= MIN_Z SE; later rows must be no worse than 1 SE."""
    actual = frame["actual"].to_numpy(float)
    cand = frame["projected"].to_numpy(float) * dev.for_players(frame)
    base = frame["projected"].to_numpy(float) * age_curve.for_players(frame)
    early = (frame["after_round"] < LATE_ROUND).to_numpy()
    d_e, se_e = paired_diff(cand[early], base[early], actual[early])
    d_l, se_l = paired_diff(cand[~early], base[~early], actual[~early]) if (~early).sum() > 1 else (0.0, 0.0)
    passed = bool(d_e < -MIN_Z * se_e and d_l <= se_l)
    return passed, {"early": {"rows": int(early.sum()), "diff": d_e, "se": se_e},
                    "late": {"rows": int((~early).sum()), "diff": d_l, "se": se_l}, "passed": passed}
