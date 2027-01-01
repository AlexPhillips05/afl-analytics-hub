"""The 10-90% range of a margin: a half-width either side of the prediction, from out-of-sample errors. Pure.

Either a fixed number of points, or a share of the predicted total (pass `totals`).
"""
from collections.abc import Sequence

import numpy as np

COVER = 0.8
SEASONS = 4     # fitted on the latest four scored seasons: margins shrink as scoring falls


def half_width(errors, totals=None, cover: float = COVER) -> float:
    """The `cover` quantile of |error|, in points, or per point of predicted total."""
    e = np.abs(np.asarray(errors, dtype=float))
    return float(np.quantile(e if totals is None else e / np.asarray(totals, dtype=float), cover))


def interval_score(errors, half_widths, cover: float = COVER) -> np.ndarray:
    """Per game, lower is better: the range's width plus 2 / (1 - cover) x the distance outside it."""
    e, h = np.abs(np.asarray(errors, dtype=float)), np.asarray(half_widths, dtype=float)
    return 2 * h + 2 / (1 - cover) * np.maximum(e - h, 0.0)


def coverage(errors, half_widths) -> float:
    return float(np.mean(np.abs(np.asarray(errors, dtype=float)) <= np.asarray(half_widths, dtype=float)))


def latest_seasons(available: Sequence[int], before: int, n: int = SEASONS) -> list[int]:
    have = sorted(s for s in set(available) if s < before)[-n:]
    if len(have) < n:
        raise ValueError(f"Need {n} scored seasons before {before}, have {have}")
    return have
