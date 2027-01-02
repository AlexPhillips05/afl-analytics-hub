from datetime import date

import pandas as pd

from fantasy_projection.lists import (club_lists, current_positions, fallback_position, position_changes)

RAW = pd.DataFrame({
    "provider_id": ["CD_I1", "CD_I2", "CD_I3", "CD_I1"], "team": ["Western Bulldogs", "Sydney", "Sydney", "Sydney"],
    "season": [2027, 2027, 2027, 2026], "given_name": ["A", "B", "C", "A"], "surname": ["X", "Y", "Z", "X"],
    "date_of_birth": [date(2000, 1, 1), date(2001, 2, 2), date(2008, 3, 3), date(2000, 1, 1)],
    "draft_year": [2018, 2019, 2026, 2018], "debut_year": [2019, 2020, None, 2019],
    "afl_position": ["MIDFIELDER", "KEY_DEFENDER", "RUCK", "MIDFIELDER"], "jumper_number": [1, 2, 3, 1],
})
def test_club_lists_map_team_names():
    lists = club_lists(RAW)
    assert sorted(lists.loc[lists["season"] == 2027, "team"]) == ["Footscray", "Sydney", "Sydney"]
    assert set(lists.columns) >= {"season", "team", "player_id", "date_of_birth", "afl_position"}


def test_positions_fall_back():
    assert fallback_position("HBFL", "MIDFIELDER") == "DEF"          # last on-field line wins
    assert fallback_position(None, "KEY_FORWARD") == "FWD"           # no games: AFL position
    assert fallback_position(None, None) == "MID"                    # nothing known


def test_current_positions_and_changes():
    lists = club_lists(RAW)
    article = {"CD_I1": ["MID", "FWD"], "CD_I2": ["DEF"]}
    current = current_positions(lists[lists["season"] == 2027], {"CD_I3": "RK"}, article).set_index("player_id")
    assert current.loc["CD_I1", "positions"] == ["MID", "FWD"] and not current.loc["CD_I1", "fallback"]
    assert current.loc["CD_I3", "positions"] == ["RUC"] and current.loc["CD_I3", "fallback"]
    stored = {"CD_I1": (["MID", "FWD"], False), "CD_I2": (["MID"], True)}
    changed = position_changes(current.reset_index(), stored)
    assert sorted(changed["player_id"]) == ["CD_I2", "CD_I3"]       # off a fallback line; no stored row


def test_an_in_season_update_is_not_undone_by_the_pre_season_article():
    listed = pd.DataFrame({"player_id": ["CD_I1", "CD_I2"], "afl_position": ["MEDIUM_DEFENDER", "RUCK"]})
    current = current_positions(listed, {}, {"CD_I1": ["MID"]})
    stored = {"CD_I1": (["MID", "FWD"], False), "CD_I2": (["RUC", "FWD"], False)}      # both from an update
    assert position_changes(current, stored).empty


def test_positions_come_from_the_article_then_a_fallback_line():
    listed = pd.DataFrame({"player_id": ["CD_I1", "CD_I2"], "afl_position": ["MEDIUM_DEFENDER", "RUCK"]})
    got = current_positions(listed, {}, {"CD_I1": ["MID", "FWD"]}).set_index("player_id")
    assert got.loc["CD_I1", "positions"] == ["MID", "FWD"] and not got.loc["CD_I1", "fallback"]
    assert got.loc["CD_I2", "positions"] == ["RUC"] and got.loc["CD_I2", "fallback"]
