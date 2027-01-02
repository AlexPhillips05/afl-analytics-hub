"""The in-season step: a projected average moved towards the player's average so far."""
from dataclasses import replace

import numpy as np
import pandas as pd

from fantasy_projection.aging import AgeCurve
from fantasy_projection.calibration import Calibration, adjustment
from fantasy_projection.in_season import (InSeason, InSeasonBlend, before_each, move, next_game_multipliers, so_far)
from fantasy_projection.new_players import NewPlayerBlend, Settings


def _games(points, season=2026, finals=(), player="a"):
    keys = [f"{player}{i}" for i in range(len(points))]
    return pd.DataFrame({"player_id": player, "season": season, "game_key": keys,
                         "date": pd.date_range(f"{season}-03-20", periods=len(points), freq="7D"),
                         "is_final": [i in finals for i in range(len(points))], "played": True,
                         "fantasy_points": np.asarray(points, float)})


def test_moves_by_the_share_and_the_games_played():
    s = InSeason(0.2, 2.0)
    np.testing.assert_allclose(move([80.0, 80.0, 80.0], [100.0, 100.0, np.nan], [2, 8, 3], s), [82.0, 83.2, 80.0])


def test_no_games_yet_changes_nothing_even_with_no_fade():
    np.testing.assert_array_equal(move([80.0], [np.nan], [0], InSeason(0.2, 0.0)), [80.0])
    np.testing.assert_allclose(move([80.0], [100.0], [1], InSeason(0.2, 0.0)), [84.0])


def test_average_so_far_leaves_out_finals_low_minutes_games_and_other_seasons():
    games = pd.concat([_games([100, 10, 80, 200], finals=(3,)), _games([50], season=2025)], ignore_index=True)
    low = pd.Series([False, True, False, False, False])
    out = so_far(games, low, 2026)
    assert out.loc["a"].tolist() == [2, 90.0]


def test_2020s_short_games_are_put_on_a_normal_games_scale():
    games = _games([80], season=2020)
    assert so_far(games, pd.Series([False]), 2020).loc["a", "in_average"] == 100.0


def test_before_each_counts_only_earlier_games_of_the_season():
    games = pd.concat([_games([60], season=2025), _games([100, 10, 80, 90])], ignore_index=True)
    low = pd.Series([False, False, True, False, False])
    out = before_each(games.sample(frac=1, random_state=1), low)
    assert out["in_games"].sort_index().tolist() == [0, 0, 1, 1, 2]
    np.testing.assert_array_equal(out["in_average"].sort_index(), [np.nan, np.nan, 100.0, 100.0, 90.0])


def test_games_still_to_be_played_dont_count():
    games = _games([100, 80, np.nan])
    games.loc[2, "played"] = False
    low = pd.Series(False, index=games.index)
    assert so_far(games, low, 2026).loc["a"].tolist() == [2, 90.0]
    assert before_each(games, low)["in_average"].tolist()[1:] == [100.0, 90.0]


def test_the_wrapper_goes_last_and_leaves_players_without_games_alone():
    players = pd.DataFrame({"age": 25.0, "proj_avg": [80.0, 80.0, np.nan], "in_average": [100.0, np.nan, 90.0],
                            "in_games": [4, 0, 4]})
    blend = InSeasonBlend(AgeCurve(), InSeason(0.1, 0.0))
    np.testing.assert_allclose(blend.for_players(players), [82 / 80, 1.0, 1.0])
    np.testing.assert_array_equal(blend.for_players(players.drop(columns=["in_average", "in_games"])), np.ones(3))


def test_next_game_multiplier_is_in_the_seasons_own_points():
    m = next_game_multipliers([64.0, 0.0], [100.0, 90.0], [3, 3], InSeason(0.5, 0.0), 2020)
    np.testing.assert_allclose(m, [72 / 64, 1.0])


def test_adjustment_puts_the_step_outside_the_other_blends():
    cal = Calibration(None, 0.1, AgeCurve(), "t", season_model=True, new_players=Settings())
    assert isinstance(adjustment(cal), NewPlayerBlend)                         # off: as it was
    on = adjustment(replace(cal, in_season=InSeason(0.1, 1.0)))
    assert isinstance(on, InSeasonBlend) and isinstance(on.inner, NewPlayerBlend)


def test_a_file_from_before_the_step_has_none():
    cal = Calibration(None, 0.1, AgeCurve(), "t")
    del cal.__dict__["in_season"]
    assert isinstance(adjustment(cal), AgeCurve)


def test_projection_inputs_carry_the_average_so_far(world):
    p = world.players.set_index("player_id")
    assert p.loc["NEW", "in_games"] == 0 and np.isnan(p.loc["NEW", "in_average"])
    assert p.loc["A1", "in_games"] == p.loc["A1", "games_so_far"]
    assert np.isclose(p.loc["A1", "in_average"], p.loc["A1", "points_so_far"] / p.loc["A1", "games_so_far"])
