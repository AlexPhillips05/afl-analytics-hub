import pandas as pd
import pytest

from lineups.notes import NoteState
from lineups.live import EXPECTED, NONE, SHEET, centre_expected, game_lineups, side_lineup
from lineups.strength import W_SUB


def _state(by_team):
    st = NoteState()
    for i, (team, pids) in enumerate(by_team.items()):
        r = pd.DataFrame({"match_id": f"m{i}", "season": 2026, "round_code": "R1", "team": team, "player_id": pids})
        st.add_match(r, pd.Series(0.0, index=r.index))
    return st


def sheet(rows, status="FINAL_TEAM"):
    return pd.DataFrame([(p, pos, status) for p, pos in rows], columns=["player_id", "position", "team_status"])


def test_final_sheet_is_a_sheet_lineup():
    s = side_lineup(sheet([("a", "C"), ("b", "SUB"), ("e", "EMERG")]), None, {"a": 10.0, "b": 10.0}, 0.0)
    assert (s.source, s.strength) == (SHEET, pytest.approx(10 + 10 * W_SUB))
    assert dict(s.players) == {"a": 1.0, "b": 1.0}


def test_a_named_sub_is_not_noted_out():
    sheets = pd.DataFrame({"fixture_id": ["f1"] * 2, "team": ["A", "A"], "player_id": ["a", "s"],
                           "position": ["C", "SUB"], "team_status": ["FINAL_TEAM"] * 2})
    out = game_lineups([("f1", "A", "B")], sheets, pd.DataFrame(columns=["fixture_id", "team", "player_id", "chance"]),
                       {"a": 10.0, "s": 20.0}, 0.0, baselines={"A": 10.0}, beta=2.0, state=_state({"A": ["a", "s"]}), lists={},
                       names={"s": "Sub Player"}, sizes={}, rounds={"f1": (2027, 1)})
    assert out["f1"].notes == []


def test_extended_squad_is_expected_over_named_players_only():
    s = side_lineup(sheet([("a", "C"), ("b", "EMERG")], status="SELECTED"), {"a": 0.9, "z": 1.0},
                    {"a": 10.0, "b": 4.0, "z": 50.0}, 0.0)
    assert s.source == EXPECTED
    assert "z" not in dict(s.players)                    # not named: left out
    assert dict(s.players)["b"] == 1.0                   # named, no projection: chance 1


def test_expected_and_none():
    assert side_lineup(None, {"a": 1.0}, {"a": 10.0}, 0.0).source == EXPECTED
    assert side_lineup(None, None, {}, 0.0) == side_lineup(None, {}, {}, 0.0)
    assert side_lineup(None, None, {}, 0.0).source == NONE


def test_game_lineups_combine_sides_and_baselines():
    sheets = pd.DataFrame({"fixture_id": ["f1"] * 2, "team": ["A", "B"], "player_id": ["a", "b"],
                           "position": ["C", "C"], "team_status": ["FINAL_TEAM"] * 2})
    chances = pd.DataFrame({"fixture_id": ["f2"], "team": ["A"], "player_id": ["a"], "chance": [1.0]})
    out = game_lineups([("f1", "A", "B"), ("f2", "A", "B")], sheets, chances, {"a": 10.0, "b": 8.0}, 0.0,
                       baselines={"A": 12.0, "B": 8.0}, beta=2.0, state=NoteState(), lists={}, names={},
                       sizes={}, rounds={"f1": (2027, 1), "f2": (2027, 1)})
    assert (out["f1"].home, out["f1"].away, out["f1"].source) == (pytest.approx(-4.0), pytest.approx(0.0), SHEET)
    assert (out["f2"].away, out["f2"].source) == (None, EXPECTED)
    assert out["f2"].home == pytest.approx(0.0)                    # the round's only expected side: centred to 0 ...
    assert out["f1"].home == pytest.approx(-4.0)                    # ... but the sheet side is untouched


def test_expected_fill_uses_the_teams_size():
    chances = {"a": 1.0, "b": 0.9}
    values = {"a": 10.0, "b": 6.0}
    assert side_lineup(None, chances, values, 0.0, size=1.5).strength == pytest.approx(10 + 0.5 * 6)
    many = {f"p{i}": 1.0 for i in range(30)}
    assert (side_lineup(None, many, {}, 1.0, size=23.0).strength - side_lineup(None, many, {}, 1.0).strength
            == pytest.approx(0.6))


def test_centre_expected_zeroes_each_rounds_expected_mean():
    games = {"f1": (-10.0, -20.0, EXPECTED, EXPECTED), "f2": (-30.0, -40.0, EXPECTED, EXPECTED),
             "f3": (-5.0, -15.0, EXPECTED, SHEET), "f4": (None, -50.0, NONE, EXPECTED)}
    rounds = {"f1": (2027, 1), "f2": (2027, 1), "f3": (2027, 1), "f4": (2027, 2)}
    out = centre_expected(games, rounds)
    r1 = [out["f1"][0], out["f1"][1], out["f2"][0], out["f2"][1], out["f3"][0]]
    assert sum(r1) / 5 == pytest.approx(0.0)
    assert out["f3"][1] == -15.0                                    # sheet side untouched
    assert out["f4"] == (None, 0.0)                                 # round 2: its own mean; None side kept
    assert out["f1"][0] - out["f1"][1] == pytest.approx(10.0)       # a two-expected game's gap is unchanged
    assert out["f2"][0] - out["f2"][1] == pytest.approx(10.0)


def _sheet(fid, team, pid):
    return pd.DataFrame({"fixture_id": [fid], "team": [team], "player_id": [pid], "position": ["C"],
                         "team_status": ["FINAL_TEAM"]})


def test_a_side_without_an_adjustment_is_none_and_the_game_is_labelled_by_adjusted_sides():
    sheets = pd.concat([_sheet("f1", "A", "a"), _sheet("f1", "B", "b"), _sheet("f3", "A", "a")])
    chances = pd.DataFrame({"fixture_id": ["f2", "f2", "f4"], "team": ["A", "B", "A"], "player_id": ["a", "b", "a"],
                            "chance": [1.0, 1.0, 1.0]})
    rounds = {f: (2027, 1) for f in ("f1", "f2", "f3", "f4", "f5")}
    out = game_lineups([(f, "A", "B") for f in ("f1", "f2", "f3", "f4", "f5")], sheets, chances,
                       {"a": 10.0, "b": 8.0}, 0.0, baselines={"A": 12.0}, beta=1.0, state=NoteState(), lists={}, names={}, sizes={},
                       rounds=rounds)
    # B has no baseline, so its side is unadjusted in every game
    assert out["f1"].source == EXPECTED            # sheet + none: not "sheet", not "none"
    assert out["f3"].source == EXPECTED            # sheet + nothing named
    assert out["f4"].source == EXPECTED            # expected + nothing
    assert out["f5"].source == NONE                # nothing on either side
    assert out["f5"].home is None and out["f5"].away is None


def test_both_sides_without_baselines_is_none_even_with_sheets():
    sheets = pd.concat([_sheet("f1", "A", "a"), _sheet("f1", "B", "b")])
    out = game_lineups([("f1", "A", "B")], sheets, pd.DataFrame(), {"a": 1.0, "b": 1.0}, 0.0, baselines={}, beta=1.0,
                       state=NoteState(), lists={}, names={}, sizes={}, rounds={"f1": (2027, 1)})
    assert out["f1"].source == NONE and out["f1"].home is None


def test_both_adjusted_sides_with_one_source_keep_it():
    sheets = pd.concat([_sheet("f1", "A", "a"), _sheet("f1", "B", "b")])
    out = game_lineups([("f1", "A", "B")], sheets, pd.DataFrame(), {"a": 1.0, "b": 1.0}, 0.0,
                       baselines={"A": 1.0, "B": 1.0}, beta=1.0, state=NoteState(), lists={}, names={}, sizes={},
                       rounds={"f1": (2027, 1)})
    assert out["f1"].source == SHEET
