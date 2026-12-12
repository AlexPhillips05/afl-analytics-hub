import numpy as np
import pandas as pd
import pytest

from brownlow.evaluate import (beats, coaches_order_probs, paired_diff, probability_frame, season_summary,
                               season_totals, three_vote_hit_rate, top3_exact_rate)


def _frame():
    # Two games, four players each; p1 polls 3 in both.
    rows = []
    for g, votes in (("g1", [3, 2, 1, 0]), ("g2", [3, 0, 1, 2])):
        for i, v in enumerate(votes):
            rows.append(dict(match_id=g, season=2025, team="T", player_id=f"p{i + 1}", given_name="A",
                             surname=f"P{i + 1}", brownlow_votes=v, coaches_votes=[10, 6, 4, 0][i]))
    return pd.DataFrame(rows)


def test_hit_rates_and_expected_votes():
    f = _frame()
    probs = np.tile([[0.7, 0.2, 0.05], [0.2, 0.5, 0.2], [0.05, 0.2, 0.4], [0.05, 0.1, 0.35]], (2, 1))
    pf = probability_frame(f, probs)
    assert pf["expected_votes"].iloc[0] == pytest.approx(2.55)
    assert three_vote_hit_rate(pf) == 1.0
    assert top3_exact_rate(pf) == 0.5           # g2's vote-getters are p1, p3, p4


def test_coaches_order_benchmark_gives_votes_in_coaches_order():
    f = _frame()
    probs = coaches_order_probs(f, pd.Series([20.0, 10.0, 15.0, 5.0] * 2))
    assert probs[:4].tolist() == [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]]


def test_season_summary():
    totals = pd.DataFrame({"season": 2025, "player_id": [f"p{i}" for i in range(12)], "given_name": "A",
                           "surname": "B", "expected": [30, 28, 5, 20, 19, 18, 17, 16, 15, 14, 13, 12],
                           "actual": [25, 31, 22, 19, 18, 17, 16, 15, 14, 13, 1, 0]})
    s = season_summary(totals)
    assert s["winner_predicted_rank"] == 2              # p1 led the count; predicted second
    assert s["top10_overlap"] == 9                      # p2 (actual 3rd) predicted 12th; p10 swapped in
    assert s["top20_mae"] == pytest.approx(np.mean(np.abs(totals["expected"] - totals["actual"])))


def test_season_totals_sum_per_player():
    pf = probability_frame(_frame(), np.tile([[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]], (2, 1)).astype(float))
    t = season_totals(pf).set_index("player_id")
    assert t.loc["p1", "expected"] == 6 and t.loc["p1", "actual"] == 6 and t.loc["p4", "actual"] == 2


def test_paired_gate_needs_two_standard_errors():
    assert paired_diff(np.array([1.0, 2.0, 3.0]), np.array([0.0, 1.0, 2.0])) == (1.0, 0.0)
    rng = np.random.default_rng(0)
    base = rng.normal(size=500)
    assert beats(base + 0.5 + rng.normal(scale=0.1, size=500), base)
    assert not beats(base + rng.normal(scale=1.0, size=500), base)
