import numpy as np
import pandas as pd

from fantasy_projection.low_minutes import low_minutes_games, recent_low_minutes
from fantasy_projection.season import projection_inputs


def _history(tog, position="C", player="P"):
    n = len(tog)
    return pd.DataFrame({"player_id": player, "game_key": [f"g{i:02}" for i in range(n)], "position": position,
                         "date": pd.date_range("2025-03-01", periods=n, freq="7D"), "time_on_ground": tog,
                         "played": True})


def test_flags_a_game_under_half_his_usual_minutes():
    assert low_minutes_games(_history([80.0] * 6 + [7.0, 80.0])).tolist() == [False] * 6 + [True, False]
    assert not low_minutes_games(_history([80.0] * 6 + [45.0])).any()          # over half


def test_needs_a_usual_from_earlier_games_only():
    assert not low_minutes_games(_history([80.0, 80.0, 80.0, 7.0])).any()      # only 3 earlier games
    assert not low_minutes_games(_history([20.0] * 5 + [80.0] * 5)).any()      # later games don't make a usual


def test_not_substitutes_or_players_who_usually_play_little():
    h = _history([80.0] * 6 + [7.0])
    h.loc[6, "position"] = "SUB"
    assert not low_minutes_games(h).any()
    assert not low_minutes_games(_history([50.0] * 6 + [7.0])).any()           # usual under 60


def test_keeps_the_index_and_finds_recent_players():
    h = pd.concat([_history([80.0] * 6 + [7.0]), _history([80.0] * 5 + [7.0] + [80.0] * 6, player="Q")],
                  ignore_index=True).sample(frac=1, random_state=1)
    flags = low_minutes_games(h)
    assert flags.index.equals(h.index) and flags.sum() == 2
    assert recent_low_minutes(h, flags) == {"P"}                                # Q's was 7 games ago


def test_projection_is_halfway_between_with_and_without(world):
    model, availability, games, lists, dob, season, after, as_of, schedule = world.full_args["pos"]
    games = games.reset_index(drop=True)
    hit = games.index[(games["player_id"] == "A1") & (games["season"] == 2025) & (games["round_number"] == 5)][0]
    exit_game = games.copy()
    exit_game.loc[hit, "time_on_ground"] = 5.0
    kw = world.full_args["kw"]
    rest = (lists, dob, season, after, as_of, schedule)
    counted = projection_inputs(model, availability, exit_game, *rest, **kw)
    dropped = projection_inputs(model, availability, exit_game.drop(index=hit), *rest, **kw)
    half = projection_inputs(model, availability, exit_game, *rest, **kw, low_minutes=True)
    i = half.players["player_id"].tolist().index("A1")
    np.testing.assert_allclose(half.expected[i], (counted.expected[i] + dropped.expected[i]) / 2)
    np.testing.assert_array_equal(half.chance, counted.chance)                  # he did play that game
    others = [j for j in range(len(half.players)) if j != i]
    np.testing.assert_array_equal(half.expected[others], counted.expected[others])
    assert half.players["low_recent"].tolist() == [p == "A1" for p in half.players["player_id"]]
