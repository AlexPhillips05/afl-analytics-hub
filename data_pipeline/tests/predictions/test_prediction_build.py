import numpy as np
import pytest

from predictions.build import LIVE, make_prediction, margin_inputs

PRE = {"home_rating": 1560.0, "away_rating": 1500.0, "home_vai": 20.0, "away_vai": 55.0,
       "expected_home_win_prob": np.float64(0.45)}


def test_margin_inputs_use_the_feature_definitions():
    assert margin_inputs(PRE) == {"elo_diff": 60.0, "vai_diff": -35.0, "elo_home_win_prob": pytest.approx(0.45)}


@pytest.mark.parametrize("p, tip", [(0.45, "West Coast"), (0.5, "Sydney"), (0.7, "Sydney")])
def test_tip_is_home_when_probability_at_least_half(p, tip):
    pred = make_prediction("f1", LIVE, "v1", "Sydney", "West Coast", {**PRE, "expected_home_win_prob": p}, -3.0)

    assert pred.tip_team == tip


def test_values_are_plain_floats():
    pred = make_prediction("f1", LIVE, "v1", "Sydney", "West Coast", PRE, np.float64(-3.5))

    assert all(type(v) is float for v in (pred.home_elo, pred.away_vai, pred.home_win_prob, pred.pred_home_margin))
    assert (pred.fixture_id, pred.source, pred.model_version) == ("f1", "live", "v1")
