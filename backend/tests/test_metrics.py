import math

import pytest

from app.metrics import match_bits, summarise, tip_correct


def test_tip_correct_counts_draws_and_tips_home_at_half():
    assert tip_correct(0.5, 80, 70)
    assert not tip_correct(0.5, 70, 80)
    assert tip_correct(0.2, 70, 70)


def test_match_bits():
    assert match_bits(0.75, 80, 70) == pytest.approx(1 + math.log2(0.75))
    assert match_bits(0.75, 70, 80) == pytest.approx(1 + math.log2(0.25))
    assert match_bits(0.6, 70, 70) == pytest.approx(1 + 0.5 * math.log2(0.6 * 0.4))


def test_summarise():
    s = summarise([(0.75, 6.0, 80, 70), (0.6, 5.0, 60, 90)])

    assert (s["games"], s["tips_correct"], s["tip_accuracy"]) == (2, 1, 0.5)
    assert s["bits_per_game"] == pytest.approx(((1 + math.log2(0.75)) + (1 + math.log2(0.4))) / 2)
    assert s["mae"] == pytest.approx((4 + 35) / 2)
    assert summarise([]) == {"games": 0, "tips_correct": 0, "tip_accuracy": None, "bits_per_game": None, "mae": None}
