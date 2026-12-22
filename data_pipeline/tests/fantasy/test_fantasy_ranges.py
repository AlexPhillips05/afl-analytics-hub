import numpy as np
import pandas as pd

from fantasy.ranges import (BAND_EDGES, RangeTable, apply_ranges, band_of, check_ranges, coverage, fit_ranges,
                            load_ranges, save_ranges)


def _games(n=40000, seed=0):
    """Expected scores with additive errors whose spread grows slowly with the expected score."""
    rng = np.random.default_rng(seed)
    e = rng.uniform(30, 120, n)
    return e, e + rng.normal(0, 15 + 0.08 * e)


def test_bands_split_at_the_edges():
    assert band_of([39.9, 40.0, 55, 100.0, 140]).tolist() == [0, 1, 2, 7, 7]
    assert len(BAND_EDGES) + 1 == 8


def test_fit_recovers_about_80_percent_in_every_band():
    e, a = _games()
    table = fit_ranges(e[:20000], a[:20000])
    passed, cov = check_ranges(table, e[20000:], a[20000:])
    assert passed
    assert all(0.77 < v["inside"] < 0.83 for v in cov["bands"].values())
    p = table.percentiles(np.array([45.0, 105.0]))
    assert p[1, 2] - p[1, 0] > p[0, 2] - p[0, 0]          # wider at the top, as the errors are
    assert (p[:, 0] <= p[:, 1]).all() and (p[:, 1] <= p[:, 2]).all()


def test_check_fails_when_ranges_are_too_narrow():
    e, a = _games()
    table = fit_ranges(e[:20000], a[:20000])
    narrow = RangeTable({b: (lo / 2, mid, hi / 2) for b, (lo, mid, hi) in table.offsets.items()})
    passed, cov = check_ranges(narrow, e[20000:], a[20000:])
    assert not passed and cov["inside"] < 0.7


def test_a_thin_band_uses_every_band_and_p10_is_never_negative():
    rng = np.random.default_rng(2)
    e = np.r_[rng.uniform(50, 90, 5000), [10.0] * 50]          # only 50 games below 40
    a = e + rng.normal(0, 20, len(e))
    table = fit_ranges(e, a)
    pooled = tuple(float(q) for q in np.quantile(a - e, (0.1, 0.5, 0.9)))
    assert np.allclose(table.offsets[0], pooled)
    assert table.percentiles(np.array([5.0]))[0, 0] == 0.0


def test_apply_replaces_percentiles_only_when_adopted(tmp_path):
    preds = pd.DataFrame({"expected_score": [60.0, 100.0], "p10": [1.0, 2.0], "p50": [3.0, 4.0], "p90": [5.0, 6.0]})
    table = RangeTable({b: (-20.0, -1.0, 22.0) for b in range(8)})
    out = apply_ranges(preds, table)
    assert out["p10"].tolist() == [40.0, 80.0] and out["p90"].tolist() == [82.0, 122.0]
    assert apply_ranges(preds, RangeTable(table.offsets, adopted=False)).equals(preds)
    assert coverage(table, [60.0], [70.0])["inside"] == 1.0
    save_ranges(table, tmp_path / "r.joblib")
    assert load_ranges(tmp_path / "r.joblib") == table and load_ranges(tmp_path / "none.joblib") is None
