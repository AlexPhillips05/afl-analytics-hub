import pandas as pd
import pytest

from lineups.baseline import current_baselines, current_sizes, lineup_diffs, team_deltas


def strengths(rows):
    return pd.DataFrame(rows, columns=["match_id", "team", "strength"])


def test_first_game_delta_is_zero_then_baseline_is_the_weighted_past():
    s = strengths([("m1", "A", 100.0), ("m2", "A", 80.0), ("m3", "A", 80.0)])
    out = team_deltas(s, half_life=1.0)
    assert out["delta"].tolist() == pytest.approx([0.0, -20.0, 80 - (0.5 * 100 + 80) / 1.5])


def test_baseline_adapts_after_repeated_absences():
    s = strengths([("m0", "A", 100.0)] + [(f"m{i}", "A", 80.0) for i in range(1, 30)])
    out = team_deltas(s, half_life=3.0)
    assert abs(out["delta"].iloc[-1]) < 0.1        # a long absence is already in the baseline


def test_teams_are_tracked_separately_and_current_baseline_includes_the_last_game():
    s = strengths([("m1", "A", 100.0), ("m1", "B", 50.0), ("m2", "A", 100.0)])
    assert team_deltas(s, 2.0)["delta"].tolist() == [0.0, 0.0, 0.0]
    assert current_baselines(s, 1e9) == pytest.approx({"A": 100.0, "B": 50.0})


def test_lineup_diffs_are_home_minus_away_and_zero_without_data():
    deltas = pd.DataFrame({"match_id": ["m1", "m1"], "team": ["A", "B"], "delta": [-5.0, 2.0]})
    history = pd.DataFrame({"match_id": ["m1", "m0"], "home_team": ["A", "A"], "away_team": ["B", "B"]})
    assert lineup_diffs(deltas, history).tolist() == [-7.0, 0.0]


def test_current_sizes_walk_the_slots_like_the_baselines():
    s = pd.DataFrame([("m1", "A", 22.4), ("m2", "A", 23.0), ("m1", "B", 22.4)], columns=["match_id", "team", "slots"])
    s["strength"] = 1.0
    assert current_sizes(s, 1e9) == pytest.approx({"A": 22.7, "B": 22.4})
    assert current_sizes(s, 1.0)["A"] == pytest.approx((0.5 * 22.4 + 23.0) / 1.5)
