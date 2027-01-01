"""Names from the WAFL's own site matched to AFL ids."""
import pandas as pd

from fantasy_projection import wafl_names
from fantasy_projection.wafl_names import match_wafl_ids


def _squads(*rows):
    return pd.DataFrame(rows, columns=["season", "player_id", "given_name", "surname", "team"])


def _ids(squads, *rows):
    frame = pd.DataFrame(rows, columns=["season", "player_id", "player_name", "club"])
    return match_wafl_ids(frame, squads).tolist()


def test_a_west_coast_or_fremantle_listed_player_is_matched_at_his_wafl_side():
    squads = _squads((2026, "a1", "Liam", "O'Brien", "West Coast"), (2026, "a2", "Sam", "Day", "Fremantle"))
    rows = (2026, "WAFL-1", "Liam OBrien", "West Coast"), (2026, "WAFL-2", "Sam Day", "Peel Thunder")
    assert _ids(squads, *rows) == ["a1", "a2"]


def test_a_lone_namesake_at_another_wafl_club_is_not_matched():
    squads = _squads((2026, "a1", "Alex", "Pearce", "Fremantle"), (2026, "a2", "Sam", "Day", "West Coast"))
    rows = (2026, "WAFL-1", "Alex Pearce", "Claremont"), (2026, "WAFL-2", "Sam Day", "Peel Thunder")
    assert _ids(squads, *rows) == ["WAFL-1", "WAFL-2"]


def test_the_right_one_of_two_namesakes_is_matched_by_club():
    squads = _squads((2026, "a1", "Bailey", "Banfield", "Fremantle"))
    rows = (2026, "WAFL-1", "Bailey Banfield", "Claremont"), (2026, "WAFL-2", "Bailey Banfield", "Peel Thunder")
    assert _ids(squads, *rows) == ["WAFL-1", "a1"]


def test_a_player_who_played_for_two_wafl_clubs_counts_either():
    squads = _squads((2026, "a1", "Sam", "Day", "Fremantle"))
    rows = (2026, "WAFL-1", "Sam Day", "Claremont"), (2026, "WAFL-1", "Sam Day", "Peel Thunder")
    assert _ids(squads, *rows) == ["a1", "a1"]


def test_a_player_listed_for_the_first_time_the_next_season_is_matched_at_any_club():
    squads = _squads((2027, "a1", "Sam", "Day", "Carlton"))
    assert _ids(squads, (2026, "WAFL-1", "Sam Day", "Claremont")) == ["a1"]


def test_a_namesake_listed_at_another_afl_club_is_not_matched():
    squads = _squads((2026, "a1", "Sam", "Day", "Carlton"), (2027, "a1", "Sam", "Day", "Carlton"))
    assert _ids(squads, (2026, "WAFL-1", "Sam Day", "Peel Thunder")) == ["WAFL-1"]


def test_two_candidates_are_not_matched():
    squads = _squads((2026, "a1", "Sam", "Day", "West Coast"), (2027, "a2", "Sam", "Day", "Carlton"))
    assert _ids(squads, (2026, "WAFL-1", "Sam Day", "West Coast")) == ["WAFL-1"]


def test_two_wafl_players_who_could_both_be_one_listed_player_are_not_matched():
    squads = _squads((2027, "a1", "Sam", "Day", "Carlton"))
    rows = (2026, "WAFL-1", "Sam Day", "Claremont"), (2026, "WAFL-2", "Sam Day", "Perth")
    assert _ids(squads, *rows) == ["WAFL-1", "WAFL-2"]


def test_a_nickname_is_matched_for_its_season_only(monkeypatch):
    monkeypatch.setattr(wafl_names, "_LISTED_AS", {(2026, "Bill Day"): "William Day"})
    squads = _squads((2026, "a1", "William", "Day", "West Coast"), (2025, "a1", "William", "Day", "West Coast"))
    assert _ids(squads, (2026, "WAFL-1", "Bill Day", "West Coast")) == ["a1"]
    assert _ids(squads, (2025, "WAFL-1", "Bill Day", "West Coast")) == ["WAFL-1"]


def test_rows_with_afl_ids_are_left_alone():
    squads = _squads((2026, "a1", "Sam", "Day", "West Coast"))
    assert _ids(squads, (2026, "CD_I1", None, None)) == ["CD_I1"]


def test_a_player_is_known_by_the_name_printed_most_often():
    squads = _squads((2026, "a1", "Jaeger", "O'Meara", "Fremantle"))
    names = ("O Meara Jaeger", "Jaeger O'meara", "Jaeger O'meara")
    assert _ids(squads, *[(2026, "WAFL-1", n, "Peel Thunder") for n in names]) == ["a1", "a1", "a1"]


def test_a_spelling_tie_goes_to_the_one_that_matches():
    squads = _squads((2026, "a1", "Jaeger", "O'Meara", "Fremantle"))
    names = ("Aaa Zed", "Jaeger O'meara")       # "Aaa Zed" sorts first and matches nobody
    assert _ids(squads, *[(2026, "WAFL-1", n, "Peel Thunder") for n in names]) == ["a1", "a1"]
