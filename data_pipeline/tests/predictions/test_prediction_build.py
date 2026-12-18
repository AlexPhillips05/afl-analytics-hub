import numpy as np
import pytest

from predictions.build import LIVE, apply_lineup, make_prediction, margin_inputs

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


LPRE = {"home_rating": 1550.0, "away_rating": 1500.0, "home_vai": 20.0, "away_vai": 0.0,
        "expected_home_win_prob": 1 / (1 + 10 ** (-70 / 400))}


def test_apply_lineup_shifts_the_gap_and_none_changes_nothing():
    assert apply_lineup(LPRE, None, None)["expected_home_win_prob"] == pytest.approx(LPRE["expected_home_win_prob"])
    shifted = apply_lineup(LPRE, -30.0, 10.0)                   # gap 70 - 30 - 10 = 30
    assert shifted["expected_home_win_prob"] == pytest.approx(1 / (1 + 10 ** (-30 / 400)))
    assert margin_inputs(shifted)["elo_diff"] == pytest.approx(50 - 40)
    assert margin_inputs(LPRE)["elo_diff"] == pytest.approx(50)


def test_make_prediction_carries_the_lineup_fields_and_tips_on_the_shifted_chance():
    pre = apply_lineup(LPRE, -100.0, 0.0)                       # gap -30: away now favoured
    p = make_prediction("f1", LIVE, "v", "Sydney", "Geelong", pre, -3.0, lineup_source="sheet",
                        lineup_notes=[{"team": "Sydney", "player": "X", "change": "out", "elo": -100.0}])
    assert (p.tip_team, p.home_lineup, p.away_lineup, p.lineup_source) == ("Geelong", -100.0, 0.0, "sheet")
    assert p.lineup_notes[0]["player"] == "X"
