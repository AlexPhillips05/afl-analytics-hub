from datetime import date

import numpy as np
import pandas as pd
import pytest

from fantasy_projection.availability import (chances_for, club_games, fit_availability, player_states,
                                             training_frame)
from tests.fantasy.helpers import synthetic_games
from tests.fantasy_projection.helpers_injury import injured_out

SEASONS = (2021, 2022, 2023, 2024)


def _world():
    games = synthetic_games(seasons=SEASONS, n_rounds=10)
    # A4 is a fringe player: plays only rounds 1-3 each season.
    games = games[~((games["player_id"] == "A4") & (games["round_number"] > 3))]
    lists = games[["season", "team", "player_id"]].drop_duplicates()
    dob = {p: date(2000, 1, 1) for p in lists["player_id"]}
    return games, lists, dob


def test_states_count_missed_games_and_share():
    games, lists, dob = _world()
    as_of = games.loc[(games["season"] == 2024) & (games["round_number"] == 6), "date"].max()
    st = player_states(games, lists, dob, 2024, as_of, half_life=4.0).set_index("player_id")
    assert st.loc["A4", "missed"] == 3 and st.loc["A1", "missed"] == 0
    assert st.loc["A4", "share"] < 0.5 < st.loc["A1", "share"]
    assert st.loc["A1", "age"] == pytest.approx(24.4, abs=0.2)


def test_training_frame_targets_and_horizons():
    games, lists, dob = _world()
    fr = training_frame(games, lists, dob, [2024], half_life=4.0)
    pre = fr[(fr["as_of_round"] == -1) & (fr["player_id"] == "A4")].sort_values("h")
    assert pre["h"].tolist() == list(range(1, 11)) and pre["played"].tolist() == [1, 1, 1] + [0] * 7
    assert len(club_games(games)) == 2 * len(SEASONS) * 10     # one row per club per game


def test_model_learns_and_the_injury_list_sets_covered_games():
    games, lists, dob = _world()
    model, report = fit_availability(games, lists, dob, fit_seasons=[2022, 2023], val_seasons=[2024])
    assert model.half_life in (4.0, 8.0, 16.0) and "val_log_loss" in report
    as_of = games.loc[(games["season"] == 2024) & (games["round_number"] == 6), "date"].max()
    st = player_states(games, lists, dob, 2024, as_of, model.half_life)
    team_games = pd.DataFrame({"team": ["A", "A"], "game_key": ["n1", "n2"], "h": [1, 2]})
    ch = chances_for(model, st[st["team"] == "A"], team_games, injured_out("A2", season=2024)).set_index(
        ["player_id", "h"])
    assert ch.loc[("A4", 1), "chance"] < ch.loc[("A1", 1), "chance"]
    # Out 1 week: the next game from the table (nil), the one after from its "just after" bucket.
    assert ch.loc[("A2", 1), "chance"] == 0.0 and ch.loc[("A2", 2), "chance"] == 0.6
    assert ch.loc[("A2", 1), "injury_bucket"] == "weeks:out" and ch.loc[("A1", 1), "injury_bucket"] is None


def test_final_point_is_after_the_last_round_once_every_game_is_played():
    from fantasy_projection.availability import as_of_points, final_point
    cg = club_games(synthetic_games())
    season = int(cg["season"].max())
    after_round, as_of = final_point(cg, season)
    s = cg[cg["season"] == season]
    assert after_round == int(s["round_number"].max()) and as_of == s["date"].max()
    # The replay's as-of points stop before the last round; the final point follows it.
    assert max(r for r, _ in as_of_points(cg, season)) < after_round
