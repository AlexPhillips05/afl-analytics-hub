"""The new-player model's pass marks."""
import numpy as np
import pandas as pd

from fantasy_projection.new_players_gate import gate


def _rows(old_error, new_error, n=200, after_round=-1, prior=0):
    """Projections out by these errors (the same error: the same projection) plus noise."""
    rng = np.random.default_rng(0)
    actual, noise = rng.uniform(20, 80, n), rng.normal(0, 2, n)
    return pd.DataFrame({"player_id": [f"p{prior}-{i}" for i in range(n)], "after_round": after_round, "prior": prior,
                         "old": actual + old_error + noise, "new": actual + new_error + noise,
                         "actual": actual})


def test_better_averages_with_level_games_pass():
    result = gate(_rows(15, 5), _rows(3, 3))
    assert result["passed"] and result["average"]["diff"] < -5


def test_no_gain_fails():
    assert not gate(_rows(5, 5), _rows(3, 3))["passed"]


def test_a_sure_but_tiny_gain_fails():
    result = gate(_rows(15, 14.9), _rows(3, 3))
    assert result["average"]["diff"] < -2 * result["average"]["se"] and not result["passed"]


def test_a_gain_that_hurts_games_or_everyone_else_fails():
    assert not gate(_rows(15, 5), _rows(3, 9))["passed"]
    everyone = pd.concat([_rows(3, 3), _rows(3, 9, n=2000, prior=100)])
    result = gate(_rows(15, 5), everyone)
    assert not result["passed"] and not result["checks"]["games_everyone"]


def test_worse_in_season_fails():
    averages = pd.concat([_rows(15, 5), _rows(5, 15, after_round=10)])
    assert not gate(averages, _rows(3, 3))["passed"]
