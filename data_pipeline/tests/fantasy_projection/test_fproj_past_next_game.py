"""The season and new-player models on past next-game projections."""
import numpy as np
import pandas as pd

from fantasy_projection.past_next_game import career_games, new_multipliers, season_multipliers, season_shift


def _rows(dates, finals=None, player="a"):
    return pd.DataFrame({"player_id": player, "season": 2024, "date": pd.to_datetime(dates),
                         "is_final": finals or [False] * len(dates)}, index=range(10, 10 + len(dates)))


SHIFTS = {2024: [(pd.Timestamp("2024-03-01"), pd.Series({"a": 4.0})), (pd.Timestamp("2024-03-10"), pd.Series({"a": 2.0}))]}


def test_a_game_takes_the_last_shift_from_before_its_day():
    rows = _rows(["2024-02-20", "2024-03-05", "2024-03-10", "2024-03-15"])
    assert season_shift(rows, SHIFTS).to_dict() == {10: 0.0, 11: 4.0, 12: 4.0, 13: 2.0}


def test_finals_and_players_without_a_shift_are_left_alone():
    assert season_shift(_rows(["2024-09-15"], [True]), SHIFTS).tolist() == [0.0]
    assert season_shift(_rows(["2024-03-05"], player="b"), SHIFTS).tolist() == [0.0]


def test_the_shift_moves_the_score_by_its_points():
    m = season_multipliers([80.0, 50.0], _rows(["2024-03-05", "2024-03-15"]), SHIFTS)
    np.testing.assert_allclose(m * [80.0, 50.0], [84.0, 52.0])


def test_career_games_count_only_earlier_games():
    games = pd.DataFrame({"player_id": ["a", "a", "b", "a"], "game_key": [3, 1, 1, 2], "played": [True, True, True, False],
                          "date": pd.to_datetime(["2024-04-01", "2024-03-01", "2024-03-01", "2024-03-08"])})
    counts = career_games(games)
    assert counts[[0, 1, 2]].tolist() == [1, 0, 0] and np.isnan(counts[3])


def test_a_new_player_moves_towards_his_average_until_his_seventh_game():
    rows = _rows(["2024-03-05"] * 4).assign(player_id=["a", "a", "b", "a"], career_games=[0, 2, 0, 6])
    m = new_multipliers([60.0] * 4, rows, {2024: pd.Series({"a": 40.0})}, 2.0)
    np.testing.assert_allclose(m * 60.0, [40.0, 50.0, 60.0, 60.0])
