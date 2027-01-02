import pandas as pd
import pytest

import project_fantasy
from fantasy_projection.after_sheet import COLUMNS, chances_after_sheet
from fantasy_projection.calibration import Calibration
from tests.fantasy_projection.test_fproj_after_sheet import (SEASON, SHEET_ROUND, _day, _history, _model, _schedule,
                                                             _sheet, world)  # noqa: F401  (world: fixture)


class Conn:
    rolled_back = False

    def rollback(self):
        self.rolled_back = True


NAMED = pd.DataFrame({"season": [2027], "round_number": [8], "team": ["Sydney"], "player_id": ["a"], "chance": [1.0]})
LATER = pd.DataFrame({"season": [2027], "round_number": [9], "team": ["Sydney"], "player_id": ["a"], "chance": [0.9],
                      "sheet_round": [8]})


@pytest.fixture
def stored(monkeypatch):
    frames = []
    monkeypatch.setattr(project_fantasy, "named_chances", lambda roster, lineups: NAMED)
    monkeypatch.setattr(project_fantasy, "write_named_chances", lambda conn, chances: frames.append(chances))
    return frames


def _rounds(frame):
    return list(zip(frame["round_number"], frame["chance"], frame["sheet_round"]))


def test_team_sheet_chances_that_cant_be_stored_dont_stop_the_run(monkeypatch, capsys, stored):
    def missing(conn, chances):
        raise RuntimeError('relation "fantasy_named_chances" does not exist')
    monkeypatch.setattr(project_fantasy, "write_named_chances", missing)
    conn = Conn()
    project_fantasy._store_named_chances(conn, None, None)
    assert conn.rolled_back
    assert "team sheet chances weren't stored" in capsys.readouterr().err


def test_the_weeks_after_are_stored_with_the_sheet(stored):
    project_fantasy._store_named_chances(Conn(), None, None, lambda: LATER)
    assert _rounds(stored[0]) == [(8, 1.0, 8), (9, 0.9, 8)]


def test_without_the_weeks_after_only_the_sheet_is_stored(stored, capsys):
    project_fantasy._store_named_chances(Conn(), None, None)
    assert _rounds(stored[0]) == [(8, 1.0, 8)] and capsys.readouterr().err == ""


def test_the_sheet_is_stored_when_the_weeks_after_fail(stored, capsys):
    def broken():
        raise ValueError("history holds a game on or after its club's sheet")
    conn = Conn()
    project_fantasy._store_named_chances(conn, None, None, broken)
    assert _rounds(stored[0]) == [(8, 1.0, 8)]
    assert conn.rolled_back                                 # a database error would fail the store too
    assert "weeks after the team sheets" in capsys.readouterr().err


def test_the_sheet_is_stored_alone_when_the_weeks_after_cant_be(monkeypatch, stored, capsys):
    def write(conn, chances):
        if (chances["round_number"] > 8).any():
            raise RuntimeError("violates foreign key constraint")
        stored.append(chances)
    monkeypatch.setattr(project_fantasy, "write_named_chances", write)
    conn = Conn()
    project_fantasy._store_named_chances(conn, None, None, lambda: LATER)
    assert [_rounds(f) for f in stored] == [[(8, 1.0, 8)]] and conn.rolled_back
    err = capsys.readouterr().err
    assert "weeks after the team sheets" in err and "weren't stored" not in err


def test_no_sheet_means_no_weeks_after(monkeypatch, stored):
    monkeypatch.setattr(project_fantasy, "named_chances", lambda roster, lineups: NAMED[:0])
    project_fantasy._store_named_chances(Conn(), None, None, lambda: pytest.fail("nothing to work out"))
    assert stored[0].empty


def test_no_later_rounds_leaves_just_the_sheet(stored):
    """A final, or the season's last round."""
    project_fantasy._store_named_chances(Conn(), None, None, lambda: LATER[:0])
    assert _rounds(stored[0]) == [(8, 1.0, 8)]


def _later(cal):
    return project_fantasy._weeks_after(None, cal, None, None, None, None, None, 2027, None, None)


def test_the_weeks_after_need_the_setting():
    cal = Calibration.__new__(Calibration)                  # an older file: no after_sheet at all
    assert _later(None) is None and _later(cal) is None
    cal.after_sheet = False
    assert _later(cal) is None
    cal.after_sheet = True
    assert callable(_later(cal))


def test_a_club_playing_twice_in_a_later_round_keeps_its_first_game(monkeypatch):
    cal = Calibration.__new__(Calibration)
    cal.after_sheet, cal.availability = True, None
    monkeypatch.setattr(project_fantasy, "sheet_games", lambda *a: pd.DataFrame({"team": ["Sydney"]}))
    monkeypatch.setattr(project_fantasy, "read_remaining_schedule", lambda conn, season: None)
    monkeypatch.setattr(project_fantasy, "chances_after_sheet", lambda *a: pd.DataFrame({
        "team": "Sydney", "player_id": ["a", "b", "a", "a"], "round_number": [9, 9, 9, 10],
        "game_key": ["g2", "g1", "g1", "g3"], "h": [3, 2, 2, 4], "chance": [0.7, 0.5, 0.9, 0.8], "sheet_round": 8}))
    later = _later(cal)
    out = later()
    assert list(out.columns) == ["season", "round_number", "team", "player_id", "chance", "sheet_round"]
    assert sorted(zip(out["player_id"], out["round_number"], out["chance"])) == [
        ("a", 9, 0.9), ("a", 10, 0.8), ("b", 9, 0.5)]
    monkeypatch.setattr(project_fantasy, "chances_after_sheet", lambda *a: pd.DataFrame(columns=list(COLUMNS)))
    assert later().empty


def test_the_weeks_after_from_a_roster_and_its_team_sheets(monkeypatch, world):  # noqa: F811
    games, lists, dob, _ = world
    cal = Calibration.__new__(Calibration)
    cal.after_sheet, cal.availability = True, _model(world)
    side = {"A0": 1.0, "A1": 1.0, "A2": 1.0, "A3": 0.0}                                     # A3 an emergency
    sheet = _sheet(side)
    # B's side is only expected: no team sheet.
    expected = _sheet({"B0": 1.0, "B1": 1.0}, team="B")
    roster = pd.concat([sheet, expected], ignore_index=True).rename(columns={"chance": "named_weight"}).assign(
        season=SEASON, is_final=False)
    lineups = pd.DataFrame({"fixture_id": f"f{SHEET_ROUND}", "team": "A", "player_id": list(side)})
    monkeypatch.setattr(project_fantasy, "read_remaining_schedule", lambda conn, season: _schedule())
    out = project_fantasy._weeks_after(None, cal, _history(world), roster, lineups, lists, dob, SEASON, None, None)()
    assert set(out["team"]) == {"A"} and set(out["sheet_round"]) == {SHEET_ROUND} and set(out["season"]) == {SEASON}
    assert sorted(out["round_number"].unique()) == list(range(SHEET_ROUND + 1, 11))
    listed = lists[(lists["season"] == SEASON) & (lists["team"] == "A")]["player_id"]
    assert set(out["player_id"]) == set(listed) and len(out) == 4 * len(listed)
    direct = chances_after_sheet(cal.availability, _history(world), lists, dob, SEASON, sheet, _schedule(), places=23)
    key = ["player_id", "round_number"]
    pd.testing.assert_series_equal(out.set_index(key)["chance"].sort_index(),
                                   direct.set_index(key)["chance"].sort_index())
    nxt = out[out["round_number"] == SHEET_ROUND + 1].set_index("player_id")["chance"]
    assert nxt["A0"] > nxt["A3"]
    # Results already in for the sheet's game: nothing to add.
    played = pd.concat([_history(world), games[(games["season"] == SEASON) & (games["round_number"] == 1)].assign(
        date=_day(SHEET_ROUND))], ignore_index=True)
    assert project_fantasy._weeks_after(None, cal, played, roster, lineups, lists, dob, SEASON, None, None)().empty


@pytest.mark.parametrize("given, used", [(None, "weekly"), ("next", "next")])
def test_the_weeks_after_use_the_new_player_model_the_weekly_projection_does(monkeypatch, given, used):
    """Also when next-game projections don't (Calibration.new_players_next off): then it isn't loaded yet."""
    cal = Calibration.__new__(Calibration)
    cal.after_sheet, cal.availability, seen = True, None, []
    monkeypatch.setattr(project_fantasy, "sheet_games", lambda *a: None)
    monkeypatch.setattr(project_fantasy, "read_remaining_schedule", lambda conn, season: None)
    monkeypatch.setattr(project_fantasy, "new_player_projection", lambda conn, cal, history, season: "weekly")
    monkeypatch.setattr(project_fantasy, "chances_after_sheet",
                        lambda *a: seen.append(a[8]) or pd.DataFrame(columns=list(COLUMNS)))
    project_fantasy._weeks_after(None, cal, None, None, None, None, None, 2027, None, given)()
    assert seen == [used]
