"""Per-game 10/50/90% ranges calibrated on out-of-fold errors (spec 5 addendum).

The simulated ranges widen in proportion to the expected score, but real errors don't: middle players' ranges were
too narrow (73% inside the 10-90% range for expected 40-60) and elite players' a little wide (83% at 100+). Here each
percentile is the expected score plus that percentile of the model's out-of-fold errors (actual - expected) among
games with a similar expected score (BAND_EDGES). Pure."""
from dataclasses import dataclass, field
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

RANGES_PATH = Path(__file__).resolve().parent.parent / "data" / "fantasy_ranges.joblib"
BAND_EDGES = (40.0, 50.0, 60.0, 70.0, 80.0, 90.0, 100.0)   # bands: <40, 40-50, ..., 90-100, 100+
QUANTILES = (0.1, 0.5, 0.9)
MIN_ROWS = 200            # a band with fewer fitting rows uses the errors of every band
# Check (decided before scoring the check seasons): overall 10-90% coverage within COVERAGE_RANGE, and every band
# with >= CHECK_BAND_ROWS rows within BAND_RANGE.
COVERAGE_RANGE = (0.78, 0.82)
BAND_RANGE = (0.75, 0.85)
CHECK_BAND_ROWS = 1000


def band_of(expected) -> np.ndarray:
    """Band index per expected score (0 = below the first edge)."""
    return np.searchsorted(np.asarray(BAND_EDGES), np.asarray(expected, float), side="right")


@dataclass(frozen=True)
class RangeTable:
    offsets: dict[int, tuple[float, float, float]]   # band -> (10th, 50th, 90th percentile of actual - expected)
    adopted: bool = True                             # False: the check failed; the simulated ranges stay
    report: dict = field(default_factory=dict)

    def percentiles(self, expected) -> np.ndarray:
        """(rows, 3) p10 / p50 / p90 for expected scores; p10 and p50 are never below 0."""
        e = np.asarray(expected, float)
        off = np.array([self.offsets[int(b)] for b in band_of(e)], float).reshape(len(e), 3)
        out = e[:, None] + off
        out[:, :2] = np.maximum(out[:, :2], 0.0)
        return out


def fit_ranges(expected, actual) -> RangeTable:
    e, a = np.asarray(expected, float), np.asarray(actual, float)
    resid, bands = a - e, band_of(e)
    pooled = tuple(float(q) for q in np.quantile(resid, QUANTILES))
    offsets, counts = {}, {}
    for b in range(len(BAND_EDGES) + 1):
        m = bands == b
        counts[b] = int(m.sum())
        offsets[b] = tuple(float(q) for q in np.quantile(resid[m], QUANTILES)) if m.sum() >= MIN_ROWS else pooled
    return RangeTable(offsets, True, {"rows": int(len(e)), "band_rows": counts})


def coverage(table: RangeTable, expected, actual) -> dict:
    """10-90% coverage overall and per band, with the share below p10 and above p90."""
    e, a = np.asarray(expected, float), np.asarray(actual, float)
    p = table.percentiles(e)
    frame = pd.DataFrame({"band": band_of(e), "below": a < p[:, 0], "above": a > p[:, 2]})
    frame["inside"] = ~(frame["below"] | frame["above"])
    per = {int(b): {"rows": int(len(g)), "inside": float(g["inside"].mean()), "below": float(g["below"].mean()),
                    "above": float(g["above"].mean())} for b, g in frame.groupby("band")}
    return {"rows": int(len(frame)), "inside": float(frame["inside"].mean()), "below": float(frame["below"].mean()),
            "above": float(frame["above"].mean()), "bands": per}


def check_ranges(table: RangeTable, expected, actual) -> tuple[bool, dict]:
    cov = coverage(table, expected, actual)
    lo, hi = COVERAGE_RANGE
    blo, bhi = BAND_RANGE
    bands_ok = all(blo <= v["inside"] <= bhi for v in cov["bands"].values() if v["rows"] >= CHECK_BAND_ROWS)
    passed = bool(lo <= cov["inside"] <= hi and bands_ok)
    return passed, {**cov, "passed": passed}


def apply_ranges(preds: pd.DataFrame, table: RangeTable) -> pd.DataFrame:
    """FantasyModel.predict output (after any ramp-up) with p10 / p50 / p90 from the table, when adopted."""
    if not table.adopted:
        return preds
    p = table.percentiles(preds["expected_score"].to_numpy(float))
    return preds.assign(p10=p[:, 0], p50=p[:, 1], p90=p[:, 2])


def save_ranges(table: RangeTable, path: Path = RANGES_PATH) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(table, path)


def load_ranges(path: Path = RANGES_PATH) -> RangeTable | None:
    """The fitted table, or None when fit_fantasy_ranges.py hasn't been run."""
    return joblib.load(path) if path.exists() else None
