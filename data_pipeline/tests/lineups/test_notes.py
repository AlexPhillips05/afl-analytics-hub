import pandas as pd
import pytest

from lineups.notes import ClubHistory, NoteState, game_notes, lineup_notes

R = 5.0
NAMES = {"daicos": "Nick Daicos", "worpel": "Jack Worpel", "greene": "Tom Green", "mills": "Callum Mills"}


def hist(previous=(), ever=(), recent=()):
    return ClubHistory(frozenset(previous), frozenset(ever), tuple((s, c, frozenset(p)) for s, c, p in recent))


def notes(players, history, values, listed=None, season=2027, beta=2.0, **kw):
    return lineup_notes("A", [(p, 1.0) for p in players], history, lambda p: values.get(p, R), beta, R, NAMES, season,
                        listed, **kw)


def rows(match_id, season, code, team, pids):
    return pd.DataFrame({"match_id": match_id, "season": season, "round_code": code, "team": team, "player_id": pids})


def test_note_state_history_and_values():
    st = NoteState(recent_games=2)
    assert st.history("A") == ClubHistory(frozenset(), frozenset(), ())
    assert st.value("x", 5.0) == 5.0
    for i, pids in enumerate([["x", "y"], ["x"], ["z"]]):
        r = rows(f"m{i}", 2026, f"R{i + 1}", "A", pids)
        st.add_match(r, pd.Series([10.0 + i] * len(r), index=r.index))
    h = st.history("A")
    assert h.previous == {"z"} and h.ever == {"x", "y", "z"}
    assert h.recent == ((2026, "R2", frozenset({"x"})), (2026, "R3", frozenset({"z"})))     # capped, oldest first
    assert st.value("x", 5.0) == 11.0 and st.value("y", 5.0) == 10.0 and st.value("nobody", 5.0) == 5.0


def test_out_is_a_listed_player_from_the_last_game_missing_now():
    got = notes(["a1"], hist(previous={"daicos", "a1"}), {"daicos": 20.0}, listed={"daicos", "a1"})
    assert got == [{"team": "A", "player": "Nick Daicos", "change": "out", "elo": pytest.approx(-30.0), "since": None}]


def test_left_is_a_missing_player_no_longer_on_the_list():
    got = notes(["a1"], hist(previous={"daicos", "a1"}), {"daicos": 20.0}, listed={"a1"})
    assert [(n["change"], n["elo"]) for n in got] == [("left", pytest.approx(-30.0))]


def test_back_has_played_for_the_club_before_new_has_not():
    values = {"worpel": 15.0, "greene": 9.0}
    got = notes(["a1", "worpel", "greene"], hist(previous={"a1"}, ever={"a1", "worpel"}), values, listed=None)
    assert [(n["player"], n["change"], n["elo"]) for n in got] == [
        ("Jack Worpel", "back", pytest.approx(20.0)), ("Tom Green", "new", pytest.approx(8.0))]


def test_out_since_needs_three_of_the_last_eight_and_names_the_last_game():
    recent = [(2026, "R18", {"mills"}), (2026, "R19", {"mills"}), (2026, "R20", {"mills"}), (2026, "R21", {"a1"})]
    h = hist(previous={"a1"}, ever={"mills", "a1"}, recent=recent)
    got = notes(["a1"], h, {"mills": 12.0}, listed={"mills", "a1"})
    assert got == [{"team": "A", "player": "Callum Mills", "change": "out_since", "elo": None, "since": "2026 R20"}]
    assert notes(["a1"], h, {"mills": 12.0}, listed={"mills", "a1"}, season=2026)[0]["since"] == "R20"
    two = hist(previous={"a1"}, recent=[(2026, "R1", {"mills"}), (2026, "R2", {"mills"}), (2026, "R3", {"a1"})])
    assert notes(["a1"], two, {"mills": 12.0}, listed={"mills", "a1"}) == []


def test_out_since_respects_the_list_only_when_lists_are_known():
    recent = [(2026, f"R{i}", {"mills", "a1"}) for i in range(1, 4)] + [(2026, "R4", {"a1"})]
    h = hist(previous={"a1"}, recent=recent)
    assert notes(["a1"], h, {"mills": 12.0}, listed={"a1"}) == []                     # delisted: not noted
    assert len(notes(["a1"], h, {"mills": 12.0}, listed=None)) == 1


def test_limits_and_small_effects():
    outs = {f"o{i}": 10.0 + i for i in range(4)}
    h = hist(previous=set(outs) | {"a1"})
    got = notes(["a1"], h, outs, listed=set(outs) | {"a1"})
    assert [n["player"] for n in got] == ["o3", "o2", "o1"]                           # 3 by |elo| (names fall back to id)
    recent = [(2026, f"R{i}", {"s1", "s2", "s3"}) for i in range(1, 4)] + [(2026, "R4", {"a1"})]
    vals = {"s1": 7.0, "s2": 9.0, "s3": 8.0}
    got = notes(["a1"], hist(previous={"a1"}, recent=recent), vals, listed={"a1", "s1", "s2", "s3"})
    assert [n["player"] for n in got] == ["s2", "s3"]                                 # 2 highest value first
    assert notes(["a1", "x"], hist(previous={"a1"}), {"x": 5.3}) == []                # |elo| < 1 dropped


def test_game_notes_order():
    home = [{"elo": 3.0, "change": "new"}, {"elo": None, "change": "out_since"}]
    away = [{"elo": -9.0, "change": "out"}, {"elo": None, "change": "out_since", "x": 1}]
    assert game_notes(home, away) == [away[0], home[0], home[1], away[1]]
