from datetime import date, timedelta

import pytest

from app.ratings import RatingRow, build_history

D0 = date(2026, 3, 5)


def _row(team, rnd, pre, post, code=None, final=False, opponent="Other", day=0):
    return RatingRow(team=team, opponent=opponent, venue="M.C.G.", round_number=25 if final else rnd,
                     round_code=code or f"R{rnd}", is_final=final, date=D0 + timedelta(days=day),
                     score_for=90, score_against=80, rating_pre=pre, rating_post=post)


def test_slots_run_opening_round_rounds_then_finals_weeks():
    rows = [_row("A", 1, 1500, 1501, day=7), _row("A", 0, 1500, 1500, day=0),
            _row("A", 0, 1, 1, code="WF", final=True, day=20), _row("A", 0, 1, 1, code="QF", final=True, day=27),
            _row("B", 0, 1, 1, code="EF", final=True, day=28), _row("A", 0, 1, 1, code="SF", final=True, day=34),
            _row("A", 0, 1, 1, code="PF", final=True, day=41), _row("A", 0, 1, 1, code="GF", final=True, day=48)]

    slots, _ = build_history(sorted(rows, key=lambda r: r.date))

    assert [s["key"] for s in slots] == ["start", "R0", "R1", "WF", "F1", "SF", "PF", "GF"]
    assert [s["label"] for s in slots] == ["Start", "OR", "1", "WF", "F1", "SF", "PF", "GF"]


def test_a_bye_carries_the_rating_flat_and_is_flagged():
    rows = [_row("A", 0, 1500, 1510, day=0), _row("B", 1, 1490, 1480, day=7), _row("A", 2, 1510, 1520, day=14),
            _row("B", 2, 1480, 1470, day=14)]

    _, teams = build_history(rows)
    by_team = {t["team"]: t["points"] for t in teams}

    a = [(p["slot"], p["rating"], p["bye"]) for p in by_team["A"]]
    assert a == [("start", 1500, False), ("R0", 1510, False), ("R1", 1510, True), ("R2", 1520, False)]
    b = [(p["slot"], p["rating"], p["bye"]) for p in by_team["B"]]   # no Opening Round game: a bye at OR
    assert b == [("start", 1490, False), ("R0", 1490, True), ("R1", 1480, False), ("R2", 1470, False)]


def test_a_club_out_of_the_finals_stops_at_its_last_game():
    rows = [_row("A", 1, 1500, 1510, day=0), _row("B", 1, 1500, 1490, day=0), _row("A", 2, 1510, 1515, day=7),
            _row("B", 2, 1490, 1485, day=7), _row("A", 0, 1515, 1520, code="QF", final=True, day=14),
            _row("B", 0, 1485, 1480, code="EF", final=True, day=15),
            _row("A", 0, 1520, 1525, code="PF", final=True, day=28)]

    slots, teams = build_history(rows)
    by_team = {t["team"]: [p["slot"] for p in t["points"]] for t in teams}

    assert [s["key"] for s in slots] == ["start", "R1", "R2", "F1", "PF"]
    assert by_team["A"] == ["start", "R1", "R2", "F1", "PF"]
    assert by_team["B"] == ["start", "R1", "R2", "F1"]   # out after week 1: no points for later weeks


def test_no_bye_after_a_clubs_last_game():
    rows = [_row("A", 1, 1500, 1510, day=0), _row("B", 1, 1500, 1490, day=0), _row("A", 2, 1510, 1515, day=7)]

    _, teams = build_history(rows)

    assert [p["slot"] for p in {t["team"]: t for t in teams}["B"]["points"]] == ["start", "R1"]


def test_change_game_and_ordering():
    rows = [_row("A", 1, 1500, 1490, opponent="B"), _row("B", 1, 1500, 1510, opponent="A")]

    _, teams = build_history(rows)

    assert [(t["team"], t["rating"]) for t in teams] == [("B", 1510), ("A", 1490)]
    point = teams[1]["points"][1]
    assert point["change"] == -10
    assert point["game"] == {"opponent": "B", "venue": "M.C.G.", "score_for": 90, "score_against": 80, "date": D0}


def test_unknown_finals_round_raises():
    with pytest.raises(ValueError, match="XF"):
        build_history([_row("A", 0, 1500, 1500, code="XF", final=True)])


def test_no_rows():
    assert build_history([]) == ([], [])
