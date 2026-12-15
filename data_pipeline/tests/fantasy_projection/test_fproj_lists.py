from datetime import date

import pandas as pd

from fantasy_projection.lists import (benchmarks, club_lists, current_positions, fallback_position, parse_positions,
                                      position_changes, stale_fantasy_file)

RAW = pd.DataFrame({
    "provider_id": ["CD_I1", "CD_I2", "CD_I3", "CD_I1"], "team": ["Western Bulldogs", "Sydney", "Sydney", "Sydney"],
    "season": [2027, 2027, 2027, 2026], "given_name": ["A", "B", "C", "A"], "surname": ["X", "Y", "Z", "X"],
    "date_of_birth": [date(2000, 1, 1), date(2001, 2, 2), date(2008, 3, 3), date(2000, 1, 1)],
    "draft_year": [2018, 2019, 2026, 2018], "debut_year": [2019, 2020, None, 2019],
    "afl_position": ["MIDFIELDER", "KEY_DEFENDER", "RUCK", "MIDFIELDER"], "jumper_number": [1, 2, 3, 1],
})
FANTASY = pd.DataFrame({"fantasy_id": [1, 2, 99], "positions": ["MID,FWD", "DEF", "RUC"],
                        "status": ["playing", "injured", "playing"], "cost": [900000, 500000, 200000],
                        "proj_avg": [101.5, 70.0, 50.0], "adp": [3.0, 40.0, 200.0], "owned_by": [80.0, 5.0, 1.0],
                        "games_played": [0, 0, 0], "avg_points": [None, None, None]})


def test_club_lists_map_team_names():
    lists = club_lists(RAW)
    assert sorted(lists.loc[lists["season"] == 2027, "team"]) == ["Footscray", "Sydney", "Sydney"]
    assert set(lists.columns) >= {"season", "team", "player_id", "date_of_birth", "afl_position"}


def test_positions_parse_and_fall_back():
    assert parse_positions("MID,FWD") == ["MID", "FWD"] and parse_positions("") == [] and parse_positions(None) == []
    assert fallback_position("HBFL", "MIDFIELDER") == "DEF"          # last on-field line wins
    assert fallback_position(None, "KEY_FORWARD") == "FWD"           # no games: AFL position
    assert fallback_position(None, None) == "MID"                    # nothing known


def test_current_positions_and_changes():
    lists = club_lists(RAW)
    current = current_positions(lists[lists["season"] == 2027], FANTASY, {"CD_I3": "RK"}).set_index("player_id")
    assert current.loc["CD_I1", "positions"] == ["MID", "FWD"] and not current.loc["CD_I1", "fallback"]
    assert current.loc["CD_I3", "positions"] == ["RUC"] and current.loc["CD_I3", "fallback"]
    stored = {"CD_I1": (["MID", "FWD"], False), "CD_I2": (["MID"], False)}
    changed = position_changes(current.reset_index(), stored)
    assert sorted(changed["player_id"]) == ["CD_I2", "CD_I3"]


def test_benchmarks_and_staleness():
    rows, unmatched = benchmarks(FANTASY, {"CD_I1", "CD_I2"})
    assert sorted(rows["player_id"]) == ["CD_I1", "CD_I2"] and unmatched == 1
    assert stale_fantasy_file(FANTASY.assign(games_played=[20, 10, 0]), season_started=False)
    assert not stale_fantasy_file(FANTASY, season_started=False)
    assert not stale_fantasy_file(FANTASY.assign(games_played=[3, 3, 0]), season_started=True)


def test_stale_benchmark_reason():
    from fantasy_projection.lists import stale_benchmark_reason
    now = pd.Timestamp("2027-03-10 12:00", tz="UTC")
    fresh = pd.Timestamp("2027-03-10 08:00", tz="UTC")
    assert stale_benchmark_reason(fresh, pd.Timestamp("2027-03-10 09:00", tz="UTC"), now) is None
    assert stale_benchmark_reason(None, None, now) is None
    assert "over 2 days" in stale_benchmark_reason(pd.Timestamp("2027-03-07", tz="UTC"), None, now)
    assert "older than the squads" in stale_benchmark_reason(
        fresh, pd.Timestamp("2027-03-12", tz="UTC"), pd.Timestamp("2027-03-12", tz="UTC"))
