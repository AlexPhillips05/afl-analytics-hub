import pandas as pd
import pytest

from fantasy_classic.check import formula_errors, verdict


def test_formula_errors_use_the_price_before_and_the_scores_up_to_the_round():
    actual = {"a": {5: 500_000, 6: 500_000}}
    errors = formula_errors(actual, {"a": {1: 50, 2: 50, 3: 50, 4: 50, 5: 50}}, {5: 10_000})
    assert errors.tolist() == [0.0]
    assert formula_errors(actual, {"a": {4: 50}}, {5: 10_000}).empty          # didn't play in round 5


def _frame(inside):
    return pd.DataFrame([(r, 500_000, 560_000, 550_000, 540_000 if ok else 561_000, 570_000)
                         for r in (6, 12) for ok in inside] + [(6, 300_000, 300_000, 300_000, 300_000, 300_000)],
                        columns=["round", "start", "real", "price", "price_p10", "price_p90"])


def test_each_mark_passes_or_fails_on_its_own():
    good = verdict(pd.Series([100.0, 1500.0, 9000.0]), _frame([True] * 8 + [False] * 2))
    assert good["formula"]["median_error"] == 1500 and good["formula"]["pass"]
    assert good["round_6"]["projected_mae"] < good["round_6"]["no_change_mae"] and good["better"]
    assert good["inside"] == pytest.approx(0.8) and good["range"]             # the player with no range isn't counted
    assert good["inside_everyone"] > 0.8
    bad = verdict(pd.Series([2500.0]), _frame([True] * 10))
    assert not bad["formula"]["pass"] and not bad["range"]
