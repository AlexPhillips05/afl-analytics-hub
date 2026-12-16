import pandas as pd
import pytest

from fantasy_projection.injuries import match_reports, parse_return


@pytest.mark.parametrize("text, expected", [
    ("Test", ("test", None, None)), ("TBC", ("tbc", None, None)), ("", ("tbc", None, None)),
    ("Season", ("season", None, None)), ("Indefinite", ("season", None, None)), ("Inactive", ("season", None, None)),
    ("1 week", ("weeks", 1, 1)), ("1 match", ("weeks", 1, 1)), ("2 matches", ("weeks", 2, 2)),
    ("1-2 weeks", ("weeks", 1, 2)), ("3–4 weeks", ("weeks", 3, 4)), ("6 to 8 weeks", ("weeks", 6, 8)),
    ("3+ weeks", ("weeks", 3, 5)), ("Mid-season", ("season", None, None)), ("Who knows", ("tbc", None, None)),
    ("Available", ("test", None, None)), ("Concussion protocols", ("weeks", 1, 2)), ("Short term", ("weeks", 1, 3)),
    ("Medium term", ("weeks", 4, 8)), ("Five matches", ("weeks", 5, 5)), ("6-plus weeks", ("weeks", 6, 8)),
    ("3 months", ("weeks", 13, 13)), ("3-4 months", ("weeks", 13, 17)), ("TBA", ("tbc", None, None)),
])
def test_parse_return(text, expected):
    assert parse_return(text) == expected


def test_round_returns_need_the_next_round():
    assert parse_return("Round 15", next_round=12) == ("weeks", 3, 3)
    assert parse_return("Round 12", next_round=12) == ("test", None, None)
    assert parse_return("Round 15") == ("tbc", None, None)


LIST = pd.DataFrame({
    "player_id": ["n", "j", "x", "y"], "team": ["Collingwood", "Collingwood", "Carlton", "Carlton"],
    "given_name": ["Nick", "Josh", "Sam", "Jack"], "surname": ["Daicos", "Daicos", "Walsh", "Daicos"],
})


def test_tables_are_matched_by_their_club_hint_or_by_most_of_their_names():
    raw = pd.DataFrame({
        "table_index": [1, 1, 2, 3],
        "club_hint": ["Branding image | AFL", "Branding image | AFL", "Carlton", None],
        "player_name": ["Nick Daicos", "Josh Daicos", "Jack Daicos", "Nobody Known"],
        "injury": ["Knee", "Ankle", "Hamstring", "Calf"],
        "estimated_return": ["Test", "1-2 weeks", "Round 9", "Season"],
    })
    reports, unmatched = match_reports(raw, LIST, {"Carlton": 6})
    assert reports.astype(object).where(reports.notna(), None).values.tolist() == [
        ["n", "Collingwood", "Knee", "Test", "test", None, None],
        ["j", "Collingwood", "Ankle", "1-2 weeks", "weeks", 1, 2],
        ["y", "Carlton", "Hamstring", "Round 9", "weeks", 3, 3],     # the hint names the club: not Collingwood's Daicos
    ]
    assert unmatched == ["Nobody Known (table 3)"]
