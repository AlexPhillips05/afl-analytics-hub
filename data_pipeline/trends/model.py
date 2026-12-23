"""Lasting impact (spec 2026-12-23-fantasy-player-trends): Ridge regression of a player's next AHEAD games minus his
season average on his recent gaps, one fit per window. Alpha by walk-forward MAE; a 2-SE gate against "nothing
changes" and "a fitted share of the points gap"; drivers read off the linear contributions. Pure."""
import math
from dataclasses import dataclass, field
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from fantasy.evaluate import MIN_Z, paired_diff
from trends.measures import MODEL_MEASURES, SHARES

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
MODEL_PATH = DATA_DIR / "trends_model.joblib"                   # refitted on every season: used live
HOLDOUT_MODEL_PATH = DATA_DIR / "trends_holdout_model.joblib"   # fitted on the development seasons: backtest rows
ALPHAS = (0.1, 1.0, 10.0, 100.0)
LINE_INPUTS = ("back", "ruck", "forward")                       # mid is the baseline
GAP_INPUTS = tuple(f"gap_{m}" for m in MODEL_MEASURES)
INPUTS = (*GAP_INPUTS, "season_fantasy_points", "log_games", *(f"line_{x}" for x in LINE_INPUTS))
SECOND_DRIVER = 0.5         # a second driver is shown if its contribution is at least this share of the first's
TOP_N = 20
INVOLVED_SHARE = 0.05       # a share's usual swing is measured among players who do the job: max(season, recent) above this


def design(rows: pd.DataFrame) -> pd.DataFrame:
    """Model inputs from trend rows. A missing gap (no CBA or kick-in data) reads as 0 (no change)."""
    X = pd.DataFrame(index=rows.index)
    for m in MODEL_MEASURES:
        X[f"gap_{m}"] = (rows[f"recent_{m}"].astype(float) - rows[f"season_{m}"].astype(float)).fillna(0.0)
    X["season_fantasy_points"] = rows["season_fantasy_points"].astype(float)
    X["log_games"] = np.log(rows["games"].astype(float))
    for x in LINE_INPUTS:
        X[f"line_{x}"] = (rows["line"] == x).astype(float)
    return X[list(INPUTS)]


@dataclass(frozen=True)
class Ridge:
    mean: np.ndarray
    sd: np.ndarray
    coef: np.ndarray
    intercept: float

    def contributions(self, X) -> np.ndarray:
        """Each input's share of the prediction above the intercept: coef x standardised input."""
        return (np.asarray(X, float) - self.mean) / self.sd * self.coef

    def gap_contributions(self, X) -> np.ndarray:
        """Slope x gap for the gap inputs (the first len(MODEL_MEASURES)), not centred on the training mean: a zero gap
        contributes exactly 0."""
        k = len(MODEL_MEASURES)
        return np.asarray(X, float)[:, :k] * self.coef[:k] / self.sd[:k]

    def predict(self, X) -> np.ndarray:
        return self.intercept + self.contributions(X).sum(axis=1)


def fit_ridge(X, y, alpha: float) -> Ridge:
    """Ridge on standardised inputs; the intercept (the mean target) isn't penalised."""
    X, y = np.asarray(X, float), np.asarray(y, float)
    mean = X.mean(axis=0)
    sd = X.std(axis=0)
    sd = np.where(sd > 0, sd, 1.0)
    Z = (X - mean) / sd
    coef = np.linalg.solve(Z.T @ Z + alpha * np.eye(Z.shape[1]), Z.T @ (y - y.mean()))
    return Ridge(mean, sd, coef, float(y.mean()))


def walk_forward(frame: pd.DataFrame, folds, alpha: float, columns=INPUTS) -> pd.Series:
    """Out-of-fold predictions: each fold season predicted by a fit on the frame's earlier seasons."""
    parts = []
    for s in folds:
        tr, va = frame[frame["season"] < s], frame[frame["season"] == s]
        fit = fit_ridge(tr[list(columns)], tr["target"], alpha)
        parts.append(pd.Series(fit.predict(va[list(columns)]), index=va.index))
    return pd.concat(parts)


def _mae(pred: pd.Series, frame: pd.DataFrame) -> float:
    return float(np.mean(np.abs(pred - frame.loc[pred.index, "target"])))


def choose_alpha(frame: pd.DataFrame, folds, alphas=ALPHAS) -> tuple[float, dict]:
    maes = {a: _mae(walk_forward(frame, folds, a), frame) for a in alphas}
    return min(maes, key=maes.get), maes


def clustered_diff(candidate, baseline, actual, clusters) -> tuple[float, float]:
    """Mean of d = |candidate - actual| - |baseline - actual| and its cluster-robust standard error: with per-cluster
    sums S_g of (d - mean) and G clusters, se = sqrt(G / (G - 1) x sum S_g^2) / n. Rows of one cluster (a player's
    neighbouring as-of rounds, whose next-games targets overlap) aren't independent."""
    actual = np.asarray(actual, float)
    d = np.abs(np.asarray(candidate, float) - actual) - np.abs(np.asarray(baseline, float) - actual)
    n = len(d)
    mean = float(d.mean())
    codes = pd.factorize(pd.Series(np.asarray(clusters)))[0] if not isinstance(clusters, pd.Series) \
        else pd.factorize(clusters)[0]
    g = int(codes.max()) + 1 if n else 0
    if g < 2:
        return mean, float("nan")
    sums = np.bincount(codes, weights=d - mean, minlength=g)
    return mean, float(math.sqrt(g / (g - 1) * float((sums ** 2).sum())) / n)


def _vs(candidate, baseline, actual, clusters) -> dict:
    d, se = clustered_diff(candidate, baseline, actual, clusters)
    return {"diff": d, "se": se, "se_by_row": paired_diff(candidate, baseline, actual)[1]}


def _player_seasons(frame: pd.DataFrame) -> np.ndarray:
    """One label per player-season: the unit the gate's standard error is clustered on."""
    return (frame["player_id"].astype(str) + "|" + frame["season"].astype(str)).to_numpy()


def gate(frame: pd.DataFrame, folds, alpha: float, min_z: float = MIN_Z) -> tuple[bool, dict]:
    """Pooled walk-forward rows: the model must beat "nothing changes" (0) and "a fitted share of the points gap"
    on MAE by >= min_z standard errors each. The SE is clustered by player-season (each player has a row at every
    as-of round and neighbouring rows' targets overlap); `se_by_row` is the paired by-row SE, kept for reference."""
    model = walk_forward(frame, folds, alpha)
    points = walk_forward(frame, folds, 0.0, ("gap_fantasy_points",)).loc[model.index]
    actual = frame.loc[model.index, "target"].to_numpy()
    clusters = _player_seasons(frame.loc[model.index])
    vs_zero = _vs(model.to_numpy(), np.zeros(len(model)), actual, clusters)
    vs_points = _vs(model.to_numpy(), points.to_numpy(), actual, clusters)
    passed = bool(vs_zero["diff"] < -min_z * vs_zero["se"] and vs_points["diff"] < -min_z * vs_points["se"])
    return passed, {"rows": int(len(model)), "clusters": int(len(set(clusters))), "mae": _mae(model, frame),
                    "vs_zero": vs_zero, "vs_points": vs_points, "passed": passed}


def _top(test: pd.DataFrame, score: np.ndarray, n: int = TOP_N) -> dict:
    """Mean target of each as-of point's top n risers and fallers by `score`."""
    t = test.assign(score=score)
    up = t.groupby(["season", "after_round"], group_keys=False).apply(lambda q: q.nlargest(n, "score"),
                                                                      include_groups=False)
    down = t.groupby(["season", "after_round"], group_keys=False).apply(lambda q: q.nsmallest(n, "score"),
                                                                        include_groups=False)
    return {"risers": float(up["target"].mean()), "fallers": float(down["target"].mean())}


def holdout_report(dev: pd.DataFrame, test: pd.DataFrame, alpha: float) -> dict:
    model = fit_ridge(dev[list(INPUTS)], dev["target"], alpha)
    points = fit_ridge(dev[["gap_fantasy_points"]], dev["target"], 0.0)
    pm, pp = model.predict(test[list(INPUTS)]), points.predict(test[["gap_fantasy_points"]])
    actual = test["target"].to_numpy()
    clusters = _player_seasons(test)
    return {"rows": int(len(test)), "mae": float(np.mean(np.abs(pm - actual))),
            "mae_zero": float(np.mean(np.abs(actual))), "mae_points": float(np.mean(np.abs(pp - actual))),
            "vs_zero": _vs(pm, np.zeros(len(pm)), actual, clusters), "vs_points": _vs(pm, pp, actual, clusters),
            "top20": {"model": _top(test, pm), "points_gap": _top(test, test["gap_fantasy_points"].to_numpy())}}


def gap_sds(rows: pd.DataFrame) -> dict[str, float]:
    """Usual swing (SD of recent - season) per model measure. Points and TOG: all rows. A share (CBA, kick-in, hitout):
    only rows where max(season, recent) > INVOLVED_SHARE, so the many players who never do the job don't shrink it."""
    out = {}
    for m in MODEL_MEASURES:
        season, recent = rows[f"season_{m}"].astype(float), rows[f"recent_{m}"].astype(float)
        gap = recent - season
        if m in SHARES:
            gap = gap[np.maximum(season.fillna(0.0), recent.fillna(0.0)) > INVOLVED_SHARE]
        out[m] = float(gap.std())
    return out


def unusual(rows: pd.DataFrame, gap_sd: dict[str, float]) -> tuple[np.ndarray, np.ndarray]:
    """Standardised gaps (rows x MODEL_MEASURES) and, per row, the one largest in size, signed. A measure whose SD
    isn't finite or is <= 0 contributes z = 0."""
    def z_of(m):
        gap = (rows[f"recent_{m}"].astype(float) - rows[f"season_{m}"].astype(float)).fillna(0.0).to_numpy()
        sd = gap_sd[m]
        return gap / sd if np.isfinite(sd) and sd > 0 else np.zeros(len(gap))    # a bad SD says nothing: z = 0

    z = np.column_stack([z_of(m) for m in MODEL_MEASURES])
    pick = np.abs(z).argmax(axis=1)
    return z[np.arange(len(z)), pick], z


def _num(v):
    return None if v is None or (isinstance(v, float) and math.isnan(v)) else float(v)


def drivers(rows: pd.DataFrame, contributions: np.ndarray, sign: np.ndarray) -> list[list[dict]]:
    """Per row: the measure contributing most in `sign`'s direction, and a second if at least SECOND_DRIVER of the
    first. contributions: (rows, MODEL_MEASURES). A row with sign 0 has none."""
    out = []
    for i, r in enumerate(rows.to_dict("records")):
        c = contributions[i] * sign[i]
        order = [j for j in np.argsort(-c, kind="stable") if c[j] > 0]
        keep = order[:1] + [j for j in order[1:2] if c[j] >= SECOND_DRIVER * c[order[0]]]
        out.append([{"measure": MODEL_MEASURES[j], "season": _num(r[f"season_{MODEL_MEASURES[j]}"]),
                     "recent": _num(r[f"recent_{MODEL_MEASURES[j]}"]), "contribution": float(contributions[i][j])}
                    for j in keep])
    return out


@dataclass
class TrendsModel:
    alpha: float
    fits: dict[int, Ridge]                    # window -> fit
    gap_sd: dict[int, dict[str, float]]       # window -> measure -> SD of gaps on the development seasons
    adopted: bool                             # False: the gate or the holdout failed; impact is never used
    fitted_on: str
    report: dict = field(default_factory=dict)


def score(model: TrendsModel, rows: pd.DataFrame, window: int, preseason: bool) -> pd.DataFrame:
    """Rows with impact (NaN pre-season or when the model isn't adopted), unusual and drivers (from the model's
    slope x gap contributions, else from the standardised gaps)."""
    signed, z = unusual(rows, model.gap_sd[window])
    if model.adopted and not preseason and len(rows):
        X = design(rows)
        fit = model.fits[window]
        impact = fit.predict(X)
        contrib = fit.gap_contributions(X)
        sign = np.sign(impact)
        best = (z * sign[:, None]).max(axis=1)          # the largest standardised gap in the impact's direction
        signed = np.where(best > 0, best * sign, 0.0)
    else:
        impact, contrib, sign = np.full(len(rows), np.nan), z, np.sign(signed)
    return rows.assign(impact=impact, unusual=signed, drivers=drivers(rows, contrib, sign))


def save_model(model: TrendsModel, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, path)


def load_model(path: Path) -> TrendsModel:
    if not path.exists():
        raise FileNotFoundError(f"{path} not found: run data_pipeline/train_trends.py first")
    return joblib.load(path)
