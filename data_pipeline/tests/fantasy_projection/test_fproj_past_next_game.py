"""The season and new-player models and the in-season step on past next-game projections."""
import numpy as np
import pandas as pd
import pytest

from fantasy_projection.in_season import InSeason
from fantasy_projection.past_next_game import (career_games, in_season_multipliers, new_multipliers, season_multipliers,
                                               season_shift)
from project_fantasy import in_season_now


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


def _season(points, season=2024, player="a", minutes=None, finals=(), start="03-20"):
    n = len(points)
    return pd.DataFrame({"player_id": player, "season": season, "game_key": [f"{season}-{i}" for i in range(n)],
                         "date": pd.date_range(f"{season}-{start}", periods=n, freq="7D"), "position": "C",
                         "is_final": [i in finals for i in range(n)], "played": True,
                         "time_on_ground": minutes or [80.0] * n, "fantasy_points": np.asarray(points, float)})


STEP = InSeason(0.1, 0.0)
# Game 3 of 2024 is a low-minutes game and the last one a final; b starts a week after a.
GAMES = pd.concat([_season([70, 72, 74, 76, 78], 2023), _season([100, 90, 80, 10, 60, 90], minutes=[80.0] * 3
                                                                + [20.0, 80.0, 80.0], finals=(5,)),
                   _season([50, 64, 120], player="b", start="03-27")], ignore_index=True)


def test_a_past_games_step_uses_only_the_games_before_it():
    rows = GAMES[GAMES["season"] == 2024].sample(frac=1, random_state=2)
    m = pd.Series(in_season_multipliers(np.full(len(rows), 80.0), rows, GAMES, STEP), rows.index).sort_index()
    averages = [80, 100, 95, 90, 90, 80, 80, 50, 57]        # 80 = no change: no game yet, or a final
    np.testing.assert_allclose(m * 80, 80 + 0.1 * (np.array(averages) - 80.0))
    for i in rows.index:                                    # nothing from that game or any later one
        changed = GAMES.copy()
        changed.loc[changed["date"] >= GAMES.at[i, "date"], "fantasy_points"] = 999.0
        again = in_season_multipliers([80.0], GAMES.loc[[i]], changed, STEP)
        np.testing.assert_allclose(again, m[i])


def test_a_live_row_gets_what_its_past_row_gets():
    for i, r in GAMES[GAMES["season"] == 2024].iterrows():
        row = GAMES.loc[[i]]
        now = in_season_now([70.0], row, GAMES[GAMES["date"] < r["date"]], STEP)
        np.testing.assert_array_equal(now, in_season_multipliers([70.0], row, GAMES, STEP))


def test_the_step_is_limited_and_on_the_seasons_own_scale():
    games = pd.concat([_season([200, 80]), _season([64, 64], season=2020)], ignore_index=True)
    rows = games.iloc[[1, 3]]
    m = in_season_multipliers([40.0, 80.0], rows, games, InSeason(0.5, 0.0))
    np.testing.assert_allclose(m, [1.25, 72 / 80])          # 200 is 5 times 40; 64 of 2020's points stay 64


def test_a_past_row_without_its_game_is_refused():
    with pytest.raises(ValueError, match="no game"):
        in_season_multipliers([80.0], _season([90]).assign(game_key="other"), GAMES, STEP)
