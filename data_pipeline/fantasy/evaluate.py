"""Fantasy metrics and the model gate."""
import numpy as np
import pandas as pd
from scipy.stats import spearmanr

# A candidate must beat the baseline in CV by at least this many standard errors of the per-game paired difference in
# absolute error. Noise-level wins go to the simpler model.
MIN_Z = 2.0


def paired_diff(candidate, baseline, actual) -> tuple[float, float]:
    """Mean and standard error of |candidate error| - |baseline error| (negative = candidate better)."""
    c, b, a = (np.asarray(x, float) for x in (candidate, baseline, actual))
    diff = np.abs(c - a) - np.abs(b - a)
    return float(diff.mean()), float(diff.std(ddof=1) / np.sqrt(len(diff)))


def cv_gate(candidate, baseline, actual, min_z: float = MIN_Z) -> bool:
    diff, se = paired_diff(candidate, baseline, actual)
    return diff < -min_z * se


def round_rank_correlation(pred, actual, rounds, min_rows: int = 20) -> float:
    """Mean Spearman correlation of projected vs actual within each round (rounds with at least min_rows rows)."""
    frame = pd.DataFrame({"p": np.asarray(pred, float), "a": np.asarray(actual, float), "r": np.asarray(rounds)})
    cors = [spearmanr(g["p"], g["a"]).statistic for _, g in frame.groupby("r") if len(g) >= min_rows]
    cors = [c for c in cors if np.isfinite(c)]
    return float(np.mean(cors)) if cors else float("nan")


def metrics(pred, actual, rounds, p10=None, p50=None, p90=None) -> dict:
    pred, actual = np.asarray(pred, float), np.asarray(actual, float)
    err = pred - actual
    out = {"rows": int(len(err)), "mae": float(np.mean(np.abs(err))), "rmse": float(np.sqrt(np.mean(err ** 2))),
           "bias": float(np.mean(err)), "rank_corr": round_rank_correlation(pred, actual, rounds)}
    if p10 is not None and p90 is not None:
        out["coverage_10_90"] = float(np.mean((actual >= np.asarray(p10)) & (actual <= np.asarray(p90))))
    if p50 is not None:
        out["below_p50"] = float(np.mean(actual <= np.asarray(p50)))
    return out


def experience_bucket(games_played) -> np.ndarray:
    bins = pd.cut(np.asarray(games_played, float), [-1, 0, 5, 20, 50, np.inf],
                  labels=["0", "1-5", "6-20", "21-50", "50+"])
    return np.asarray(bins.astype(str))


def status_labels(features: pd.DataFrame) -> np.ndarray:
    return np.where(features["is_emergency"] > 0, "emergency",
                    np.where(features["is_bench"] > 0, "bench", "selected"))


def breakdown(pred, actual, groups) -> dict[str, dict]:
    frame = pd.DataFrame({"e": np.abs(np.asarray(pred, float) - np.asarray(actual, float)),
                          "g": np.asarray(groups)})
    return {str(k): {"rows": int(len(v)), "mae": float(v["e"].mean())} for k, v in frame.groupby("g")}
