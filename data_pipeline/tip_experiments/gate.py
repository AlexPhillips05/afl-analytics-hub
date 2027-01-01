"""Choosing settings on earlier seasons only, and the pass marks. Pure.

A key is (gamma, carryover, finals_k); the live settings are LIVE_KEY. All frames share one index (the same matches).
"""
from collections.abc import Callable, Mapping, Sequence

import numpy as np
import pandas as pd

from layer2.evaluate import MIN_Z, TARGET, paired_mae_diff, score
from layer2.splits import VALIDATION_SEASONS, scored_rows
from lineups.model import TRAIN_FIRST, fit_lineup
from tip_experiments.effects import EFFECT_FIRST, add_points, fit_effects, term_points

Key = tuple[float, float, float]
LIVE_KEY: Key = (0.0, 0.8, 34.0)
PHASES = (("R0-5", 0, 5), ("R6-12", 6, 12), ("R13-18", 13, 18), ("R19+", 19, 99))


def bits(prob, margin) -> np.ndarray:
    p, m = np.clip(np.asarray(prob, dtype=float), 1e-12, 1 - 1e-12), np.asarray(margin)
    return np.where(m == 0, 1 + 0.5 * np.log2(p * (1 - p)), np.where(m > 0, 1 + np.log2(p), 1 + np.log2(1 - p)))


def _tie(key: Key) -> tuple[float, ...]:
    gamma, carryover, finals_k = key
    return (gamma, abs(carryover - LIVE_KEY[1]), abs(finals_k - LIVE_KEY[2]), carryover, finals_k)


def choose(frames: Mapping[Key, pd.DataFrame], first: int, last: int) -> Key:
    """The settings with the best mean bits on scored seasons first..last, the lineup shift fitted on the same rows."""
    def rank(key: Key):
        f = frames[key]
        rows = f.index[scored_rows(f, first, last)]
        train = f.loc[rows]
        mean = float(bits(fit_lineup(f, rows).prob(train), train[TARGET]).mean())
        return (-round(mean, 10), *_tie(key))
    return min(frames, key=rank)


def _rows(frame: pd.DataFrame, first: int, last: int) -> pd.Index:
    return frame.index[scored_rows(frame, first, last)]


def grid_oof(frames: Mapping[Key, pd.DataFrame]) -> tuple[pd.DataFrame, dict[int, Key]]:
    """Walk-forward predictions, each season with the settings and fit of the seasons before it; the settings used."""
    parts, picks = [], {}
    for s in VALIDATION_SEASONS:
        picks[s] = choose(frames, TRAIN_FIRST, s - 1) if len(frames) > 1 else next(iter(frames))
        f = frames[picks[s]]
        fit, val = fit_lineup(f, _rows(f, TRAIN_FIRST, s - 1)), f.loc[_rows(f, s, s)]
        parts.append(pd.DataFrame({"margin": fit.margin(val), "prob": fit.prob(val)}, index=val.index))
    return pd.concat(parts), picks


def term_oof(frame: pd.DataFrame, term: str) -> pd.DataFrame:
    """Walk-forward predictions of the live model plus one term, its effect estimated on earlier seasons."""
    parts = []
    for s in VALIDATION_SEASONS:
        fit, val = fit_lineup(frame, _rows(frame, TRAIN_FIRST, s - 1)), frame.loc[_rows(frame, s, s)]
        effects = fit_effects(frame, _rows(frame, EFFECT_FIRST, s - 1))
        margin, prob = add_points(fit, val, term_points(effects, [term], val))
        parts.append(pd.DataFrame({"margin": margin, "prob": prob}, index=val.index))
    return pd.concat(parts)


def compare(candidate: pd.DataFrame, live: pd.DataFrame, frame: pd.DataFrame) -> dict:
    """Candidate against live on the same games. usual_bar: MAE better by MIN_Z SE and better bits."""
    a, b = (score(p["margin"], p["prob"].to_numpy(), frame) for p in (candidate, live))
    diff, se = paired_mae_diff(candidate["margin"], live["margin"], frame)
    bits_diff = a["bits_per_game"] - b["bits_per_game"]
    return {"candidate": a, "live": b, "mae_diff": diff, "mae_se": se, "z": diff / se if se else 0.0,
            "bits_diff": bits_diff, "usual_bar": bool(diff < -MIN_Z * se and bits_diff > 0),
            "not_worse": bool(diff <= 0 and bits_diff >= 0),
            "better": bool(diff < 0 and bits_diff > 0)}


def by_phase(candidate: pd.DataFrame, live: pd.DataFrame, frame: pd.DataFrame) -> dict[str, dict]:
    """Information only."""
    f = frame.loc[candidate.index]
    masks = {n: ~f["is_final"] & f["round_number"].between(lo, hi) for n, lo, hi in PHASES} | {"finals": f["is_final"]}
    out = {}
    for name, mask in masks.items():
        if mask.any():
            c = compare(candidate[mask], live[mask], frame)
            out[name] = {"games": int(mask.sum()), "mae_diff": c["mae_diff"], "mae_se": c["mae_se"],
                         "bits_diff": c["bits_diff"]}
    return out


def holdout_if_passed(passed: Sequence[str], scorer: Callable[[], dict]) -> dict | None:
    return scorer() if passed else None
