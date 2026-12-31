import numpy as np
import pandas as pd

from fantasy_projection.level_gate import gate_level, gate_low_minutes


def _frame(n=600):
    rng = np.random.default_rng(0)
    actual = rng.normal(70, 15, n)
    return pd.DataFrame({"player_id": [f"p{i % 120}" for i in range(n)], "season": 2018 + np.arange(n) % 3,
                         "after_round": np.where(np.arange(n) % 2, -1, 10), "actual": actual,
                         "base": actual + rng.normal(-3, 8, n), "low_recent": np.arange(n) % 10 == 0})


def test_level_passes_when_it_removes_a_bias_and_fails_when_it_adds_one():
    f = _frame()
    below_top = f["base"].rank(ascending=False) > 90       # the top is a mark of its own
    assert gate_level(f.assign(level=f["base"] + np.where(below_top, 3.0, 0.0)))["passed"]
    worse = gate_level(f.assign(level=f["base"] - 6))
    assert not worse["passed"] and not worse["checks"]["pre_season"]


def test_level_fails_when_the_top_goes_further_over():
    f = _frame()
    top = f["base"].rank(ascending=False) <= 90
    assert not gate_level(f.assign(level=f["base"] + np.where(top, 8.0, 0.0)))["checks"]["top"]


def test_low_minutes_only_has_to_be_no_worse_on_the_players_it_touches():
    f = _frame()
    better = np.where(f["low_recent"], (f["base"] + f["actual"]) / 2, f["base"])
    assert gate_low_minutes(f, f["base"], better)["passed"]
    assert gate_low_minutes(f, f["base"], f["base"])["passed"]
    assert not gate_low_minutes(f, f["base"], f["base"] - np.where(f["low_recent"], 9.0, 0.0))["passed"]
