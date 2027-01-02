import numpy as np
import pandas as pd
import pytest

from fantasy.roster import (BENCH_STATUS, EMERGENCY_STATUS, EXPECTED, SELECTED, build_roster, lineup_frame,
                            named_chances, recent_players, sheet_games)
from tests.fantasy.helpers import synthetic_games

FIXTURE = pd.DataFrame([{"fixture_id": "f7", "season": 2025, "round_number": 7, "is_final": False,
                         "date": pd.Timestamp(2025, 4, 19), "home_team": "A", "away_team": "B",
                         "home_win_prob": 0.7}])


def _history():
    games = synthetic_games()
    # A4 only played early in 2025: not one of A's last 3 games.
    return games[~((games["player_id"] == "A4") & (games["season"] == 2025) & (games["round_number"] > 3))]


def test_without_lineups_recent_players_are_expected_with_last_position():
    roster = build_roster(_history(), FIXTURE, pd.DataFrame(columns=["fixture_id", "team", "player_id", "position",
                                                                     "team_status"]))
    a = roster[roster["team"] == "A"]
    assert sorted(a["player_id"]) == ["A0", "A1", "A2", "A3"]
    assert (a["status"] == EXPECTED).all()
    assert a.set_index("player_id").loc["A0", "position"] == "RK"
    np.testing.assert_allclose(a["team_win_prob"], 0.7)
    np.testing.assert_allclose(roster.loc[roster["team"] == "B", "team_win_prob"], 0.3)


def test_final_team_sets_statuses_and_extended_squad_does_not():
    lineups = pd.DataFrame({"fixture_id": "f7", "team": "A", "player_id": ["A0", "A1", "A9", "A3"],
                            "position": ["RK", "INT", "C", "EMERG"], "team_status": "FINAL_TEAM"})
    roster = build_roster(_history(), FIXTURE, lineups).set_index("player_id")
    assert roster.loc["A0", "status"] == SELECTED and roster.loc["A1", "status"] == BENCH_STATUS
    assert roster.loc["A3", "status"] == EMERGENCY_STATUS and roster.loc["A9", "status"] == SELECTED  # debutant
    assert "A2" not in roster.index                       # not named: no row
    extended = build_roster(_history(), FIXTURE, lineups.assign(team_status="EXTENDED"))
    assert (extended.loc[extended["team"] == "A", "status"] == EXPECTED).all()


def test_first_round_uses_last_season():
    games = synthetic_games(seasons=(2024,))
    fixture = FIXTURE.assign(season=2025, round_number=1, date=pd.Timestamp(2025, 3, 8))
    assert recent_players(games[games["played"]], "A", 2025, pd.Timestamp(2025, 3, 8)) == ["A0", "A1", "A2", "A3",
                                                                                         "A4"]
    assert len(build_roster(games, fixture, pd.DataFrame(columns=["fixture_id", "team", "player_id", "position",
                                                                  "team_status"]))) == 10


def test_lineup_frame_maps_names_and_rejects_unknown_fixtures():
    raw = pd.DataFrame({"provider_id": ["f7", "f0"], "team": ["Sydney Swans", "Geelong Cats"],
                        "player_id": ["a", "b"], "position": ["C", "FF"], "team_status": "FINAL_TEAM",
                        "given_name": "x", "surname": "y"})
    out = lineup_frame(raw, {"f7", "f0"}, {"f7"})
    assert out.to_dict("records") == [{"fixture_id": "f7", "team": "Sydney", "player_id": "a", "position": "C",
                                       "team_status": "FINAL_TEAM"}]
    with pytest.raises(ValueError, match="load_fixture.py"):
        lineup_frame(raw, {"f7"}, {"f7"})


def test_lineup_frame_drops_duplicated_player_rows():
    row = {"provider_id": "f7", "team": "Sydney Swans", "player_id": "a", "position": "C",
           "team_status": "FINAL_TEAM", "given_name": "x", "surname": "y"}
    raw = pd.DataFrame([row, {**row, "position": "FF"}])
    out = lineup_frame(raw, {"f7"}, {"f7"})
    assert len(out) == 1 and out["position"].item() == "FF"


def test_named_weights_on_the_roster():
    columns = ["fixture_id", "team", "player_id", "position", "team_status"]
    none = pd.DataFrame(columns=columns)
    assert build_roster(_history(), FIXTURE, none)["named_weight"].isna().all()      # recent players: neutral
    expected = build_roster(_history(), FIXTURE, none, {"A": [("A0", "RK"), ("A1", "C")]})
    assert (expected.loc[expected["team"] == "A", "named_weight"] == 1.0).all()
    squad = pd.DataFrame({"fixture_id": "f7", "team": "A", "player_id": [f"P{i}" for i in range(12)],
                          "position": ["RK", "C", *["INT"] * 10], "team_status": "EXTENDED"})
    weights = build_roster(_history(), FIXTURE, squad).query("team == 'A'")["named_weight"].tolist()
    assert weights == [1.0, 1.0, *[0.5] * 10]


def test_a_final_team_counts_every_interchange_name_in_full():
    sheet = pd.DataFrame({"fixture_id": "f7", "team": "A", "player_id": [f"P{i}" for i in range(10)],
                          "position": ["RK", "C", *["INT"] * 8], "team_status": "FINAL_TEAM"})
    weights = build_roster(_history(), FIXTURE, sheet).query("team == 'A'")["named_weight"].tolist()
    assert weights == [1.0] * 10


def test_named_chances_are_for_clubs_with_a_sheet_only():
    sheet = pd.DataFrame([("f7", "A", "A0", "RK", "FINAL_TEAM"), ("f7", "A", "A1", "INT", "FINAL_TEAM"),
                          ("f7", "A", "A2", "EMERG", "FINAL_TEAM")],
                         columns=["fixture_id", "team", "player_id", "position", "team_status"])
    got = named_chances(build_roster(_history(), FIXTURE, sheet), sheet)
    assert list(got.columns) == ["season", "round_number", "team", "player_id", "chance"]
    assert got.values.tolist() == [[2025, 7, "A", "A0", 1.0], [2025, 7, "A", "A1", 1.0], [2025, 7, "A", "A2", 0.0]]
    assert named_chances(build_roster(_history(), FIXTURE, sheet.iloc[:0]), sheet.iloc[:0]).empty


def test_only_a_players_first_game_of_a_round_counts():
    fixtures = pd.concat([FIXTURE, FIXTURE.assign(fixture_id="f7b", date=pd.Timestamp(2025, 4, 23))])
    sheet = pd.DataFrame([("f7", "A", "A0", "RK", "FINAL_TEAM"), ("f7b", "A", "A0", "EMERG", "FINAL_TEAM"),
                          ("f7b", "A", "A1", "C", "FINAL_TEAM")],
                         columns=["fixture_id", "team", "player_id", "position", "team_status"])
    got = named_chances(build_roster(_history(), fixtures, sheet), sheet)
    assert got[["player_id", "chance"]].values.tolist() == [["A0", 1.0], ["A1", 1.0]]
    assert got.index.tolist() == [0, 1]


DAY = pd.Timestamp(2025, 4, 19)


def _sheets(*rows):
    """(roster, lineups) from (game, team, player, chance, day, is_final)."""
    roster = pd.DataFrame(rows, columns=["game_key", "team", "player_id", "named_weight", "date", "is_final"])
    roster = roster.assign(season=2025, round_number=7)
    lineups = roster[["game_key", "team"]].rename(columns={"game_key": "fixture_id"})
    return roster, lineups


def _played(*games):
    return pd.DataFrame(games, columns=["team", "date"])


def _sheet_rows(roster, lineups, played=_played(("Z", DAY))):
    got = sheet_games(roster, lineups, played)
    assert list(got.columns) == ["team", "player_id", "chance", "round_number", "game_key", "date"]
    return got[["game_key", "team", "player_id", "chance"]].values.tolist()


def test_sheet_games_are_each_clubs_first_with_a_sheet():
    later = DAY + pd.Timedelta(days=4)
    roster, lineups = _sheets(("g2", "A", "a1", 0.0, later, False), ("g2", "A", "a2", 1.0, later, False),
                              ("g1", "A", "a1", 1.0, DAY, False), ("g1", "B", "b1", 1.0, DAY, False))
    assert _sheet_rows(roster, lineups) == [["g1", "A", "a1", 1.0], ["g1", "B", "b1", 1.0]]
    assert _sheet_rows(roster, lineups[lineups["team"] == "B"]) == [["g1", "B", "b1", 1.0]]     # A: no sheet yet


def test_a_game_already_played_leaves_only_its_club_out():
    later = DAY + pd.Timedelta(days=4)
    roster, lineups = _sheets(("g1", "A", "a1", 1.0, DAY, False), ("g3", "B", "b1", 1.0, DAY, False),
                              ("g4", "B", "b2", 1.0, later, False), ("g5", "C", "c1", 1.0, DAY, False))
    played = _played(("A", DAY), ("B", DAY), ("C", DAY - pd.Timedelta(days=7)))
    assert _sheet_rows(roster, lineups, played) == [["g5", "C", "c1", 1.0], ["g4", "B", "b2", 1.0]]


def test_finals_and_a_sheet_sure_of_nobody_are_left_out():
    roster, lineups = _sheets(("g1", "A", "a1", 1.0, DAY, True), ("g2", "B", "b1", 0.6, DAY, False),
                              ("g3", "C", "c1", 1.0, DAY, False), ("g3", "C", "c2", 0.0, DAY, False))
    assert _sheet_rows(roster, lineups) == [["g3", "C", "c1", 1.0], ["g3", "C", "c2", 0.0]]
    final = roster[roster["is_final"]]
    assert _sheet_rows(final, lineups) == []
