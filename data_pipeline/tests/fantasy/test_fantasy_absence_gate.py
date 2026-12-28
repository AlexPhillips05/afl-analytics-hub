import json

import numpy as np
import pandas as pd
import pytest

import train_fantasy
from fantasy.absence_gate import choose_parts, clustered_diff, situations


def _scores(actual, errors):
    """score(parts) = actual + noise whose size is the sum of what each part adds or removes."""
    rng = np.random.default_rng(0)
    noise = rng.normal(0, 1, len(actual))
    return lambda parts: actual + noise * (10 + sum(errors[p] for p in parts))


def test_parts_are_tested_in_order_against_the_ones_kept():
    actual, clusters = np.zeros(2000), np.repeat(np.arange(200), 10)
    seen = []
    score = _scores(actual, {"ruck": -1, "clearance": -1, "midfield": 0.5})
    kept, results = choose_parts(lambda p: seen.append(p) or score(p), actual, clusters)
    assert kept == ("ruck", "clearance") and [r["kept"] for r in results] == [True, True, False]
    assert seen == [(), ("ruck",), ("ruck", "clearance"), ("ruck", "clearance", "midfield")]
    kept, results = choose_parts(_scores(actual, {"ruck": -1, "clearance": 0, "midfield": -5}), actual, clusters)
    assert kept == ("ruck",) and results[2] == {"part": "midfield", "tested": False, "kept": False}
    rng = np.random.default_rng(1)
    kept, _ = choose_parts(lambda p: rng.normal(0, 10, 2000), actual, clusters)
    assert kept == ()


def test_clustered_diff():
    one = clustered_diff([4.0, 3.0], [5.0, 5.0], [0.0, 0.0], ["a", "b"])
    two = clustered_diff([4.0, 4.0, 3.0, 3.0], [5.0] * 4, [0.0] * 4, ["a", "a", "b", "b"])
    assert one[0] == two[0] == -1.5 and one[1] == pytest.approx(two[1]) == pytest.approx(0.5)


def test_situations():
    rows = pd.DataFrame({"hitout_share": [0.5, 0.5, 0.0], "ho_supply": [0.5, 1.5, 1.0], "cl_share": 0.0,
                         "cl_supply": 1.0, "fantasy_points": [80.0, 60.0, 50.0]})
    out = situations(rows, [70.0, 70.0, 50.0], [78.0, 62.0, 50.0])
    assert out["main ruck out"]["bias_before"] == 10 and out["main ruck out"]["bias_after"] == 2
    assert out["ruck back in"]["mae_after"] == 2 and out["everyone else"]["rows"] == 1 and out["all"]["rows"] == 3


def test_absence_parts_only_once_adopted(tmp_path, monkeypatch):
    path = tmp_path / "fantasy_absences.json"
    monkeypatch.setattr(train_fantasy, "ABSENCES_PATH", path)
    assert train_fantasy.absence_parts() == ()
    path.write_text(json.dumps({"parts": ["ruck"], "adopted": False}))
    assert train_fantasy.absence_parts() == ()
    path.write_text(json.dumps({"parts": ["ruck", "clearance"], "adopted": True}))
    assert train_fantasy.absence_parts() == ("ruck", "clearance")
