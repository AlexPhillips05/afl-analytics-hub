import numpy as np
import pandas as pd
import pytest

from fantasy.evaluate import breakdown, cv_gate, experience_bucket, metrics, paired_diff, status_labels


def test_gate_needs_two_standard_errors():
    rng = np.random.default_rng(0)
    actual = pd.Series(rng.normal(70, 25, 5000))
    baseline = actual + rng.normal(0, 20, 5000)
    better = actual + rng.normal(0, 17, 5000)
    noise = baseline.copy()          # identical errors: no improvement at all
    assert cv_gate(better, baseline, actual)
    assert not cv_gate(noise, baseline, actual)
    diff, se = paired_diff(better, baseline, actual)
    assert diff < 0 and se > 0


def test_metrics_coverage_rank_and_bias():
    actual = np.arange(40, dtype=float)
    pred = actual + 1
    m = metrics(pred, actual, ["r1"] * 40, p10=actual - 5, p50=actual, p90=actual + 5)
    assert m["mae"] == pytest.approx(1) and m["bias"] == pytest.approx(1)
    assert m["rank_corr"] == pytest.approx(1) and m["coverage_10_90"] == 1 and m["below_p50"] == 1


def test_buckets_and_status():
    assert experience_bucket(np.array([0, 3, 10, 30, 200])).tolist() == ["0", "1-5", "6-20", "21-50", "50+"]
    f = pd.DataFrame({"is_bench": [0.0, 1.0, 0.0], "is_emergency": [0.0, 0.0, 1.0]})
    assert status_labels(f).tolist() == ["selected", "bench", "emergency"]
    b = breakdown(np.array([1.0, 3.0]), np.array([0.0, 0.0]), np.array(["x", "y"]))
    assert b == {"x": {"rows": 1, "mae": 1.0}, "y": {"rows": 1, "mae": 3.0}}
