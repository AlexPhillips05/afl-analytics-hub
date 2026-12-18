import pandas as pd
import pytest

from lineups.strength import LINEUP_SIZE, W_SUB, expected_strength, match_strengths, sheet_strength, slot_weight


def test_slot_weights():
    assert (slot_weight("C"), slot_weight("INT"), slot_weight(None), slot_weight("SUB")) == (1.0, 1.0, 1.0, W_SUB)
    assert LINEUP_SIZE == pytest.approx(22.4)


def test_match_strengths_sum_values_with_the_sub_weighted():
    games = pd.DataFrame({"match_id": ["m1"] * 3 + ["m2"], "season": [2023] * 4, "date": ["d1"] * 3 + ["d2"],
                          "team": ["A", "A", "B", "A"], "position": ["C", "SUB", "C", "C"]})
    out = match_strengths(games, pd.Series([10.0, 10.0, 7.0, 3.0]))
    assert out[["match_id", "team", "strength"]].values.tolist() == [
        ["m1", "A", 10 + 10 * W_SUB], ["m1", "B", 7.0], ["m2", "A", 3.0]]


def test_match_strengths_also_returns_the_slot_weights():
    rows = [("m1", "A", p) for p in ["C"] * 22 + ["SUB"]] + [("m1", "B", p) for p in ["C"] * 23]
    games = pd.DataFrame(rows, columns=["match_id", "team", "position"]).assign(season=2023, date="d1")
    out = match_strengths(games, pd.Series([1.0] * len(games))).set_index("team")
    assert out["slots"].to_dict() == {"A": pytest.approx(22.4), "B": 23.0}


def test_sheet_strength_leaves_out_emergencies_and_uses_replacement_for_unknowns():
    values = {"a": 10.0, "b": 5.0}
    players = [("a", "C"), ("b", "SUB"), ("x", "INT"), ("e", "EMERG")]
    assert sheet_strength(values, players, replacement=2.0) == pytest.approx(10 + 5 * W_SUB + 2)


def test_expected_strength_fills_the_size_from_the_most_likely_players():
    values = {"a": 10.0, "b": 6.0, "c": 4.0}
    chances = [("c", 0.5), ("a", 1.0), ("b", 1.0)]
    assert expected_strength(values, chances, 0.0, size=2.0) == pytest.approx(16.0)
    assert expected_strength(values, chances, 0.0, size=2.25) == pytest.approx(16 + 0.25 * 4)


def test_expected_strength_scales_up_short_lists_and_is_none_without_chances():
    assert expected_strength({"a": 10.0, "b": 6.0}, [("a", 0.5), ("b", 0.5)], 0.0, size=2.0) == pytest.approx(16.0)
    assert expected_strength({}, [], 0.0) is None
    assert expected_strength({}, [("a", 0.0)], 0.0) is None


def test_expected_strength_fills_to_the_teams_size():
    values = {"a": 10.0, "b": 6.0, "c": 4.0}
    chances = [("a", 1.0), ("b", 0.99), ("c", 0.98)]
    assert expected_strength(values, chances, 0.0, size=2.97) == pytest.approx(10 + 6 * 0.99 + 4 * 0.98)
    assert expected_strength(values, chances, 0.0, size=2.4) == pytest.approx(10 * 1.0 + 6 * 0.99 + 0.41 * 4)
    many = [(f"p{i}", 1.0) for i in range(30)]
    assert expected_strength({}, many, 1.0, size=23.0) - expected_strength({}, many, 1.0) == pytest.approx(0.6)
