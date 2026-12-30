import pandas as pd

from market_ranks.match import enough_matched, match_ranks
from market_ranks.parse import read_source2, read_source1

SOURCE1 = """Rankings 300
2
Max King
SK · FWD · 26yo
1
Bailey Smith
GE · MID · 26yo
NR
Some Rookie
CA · DEF · 18yo
3
Paddy Dow
SK · MID/FWD · 27yo
"""
SOURCE2 = """name,team,projAvg
Low Man,CAR,50.5
Tassie Kid,TAS,99
Top Man,GEE,110.2
"""
LISTS = pd.DataFrame([
    ("p1", "Bailey", "Smith", "Geelong"), ("p2", "Max", "King", "St Kilda"), ("p3", "Max", "King", "Sydney"),
    ("p4", "Patrick", "Dow", "St Kilda"), ("p5", "Bradley", "Hill", "St Kilda"),
], columns=["player_id", "given_name", "surname", "team"])


def ranked(*rows):
    return pd.DataFrame(rows, columns=["rank", "player_name", "club"])


def test_source1_text_in_rank_order_without_the_unranked():
    assert read_source1(SOURCE1).values.tolist() == [[1, "Bailey Smith", "GE"], [2, "Max King", "SK"], [3, "Paddy Dow", "SK"]]
    assert read_source1("something else\nentirely").empty


def test_source2_ranked_by_projected_average_without_tasmania():
    assert read_source2(SOURCE2).values.tolist() == [[1, "Top Man", "GEE"], [2, "Low Man", "CAR"]]


def test_names_shared_shortened_and_unknown():
    frame, unmatched = match_ranks(ranked((1, "Bailey Smith", "GE"), (2, "Max King", "SK"), (3, "Max King", "SY"),
                                          (4, "Paddy Dow", "SK"), (5, "Brad Hill", "STK"), (6, "Not Listed", "CA")), LISTS)
    assert frame.values.tolist() == [["p1", 1], ["p2", 2], ["p3", 3], ["p4", 4], ["p5", 5]]
    assert unmatched == ["6 Not Listed (CA)"]


def test_a_player_printed_twice_keeps_his_better_rank():
    frame, _ = match_ranks(ranked((4, "Bailey Smith", "GE"), (2, "Bailey Smith", "GEE")), LISTS)
    assert frame.values.tolist() == [["p1", 2]]


def test_the_stop_counts_only_the_first_300_ranks():
    ranks = pd.DataFrame({"rank": range(1, 501)})
    assert enough_matched(ranks, pd.DataFrame({"rank": range(1, 286)}))          # 285 of 300 = 95%
    assert not enough_matched(ranks, pd.DataFrame({"rank": range(1, 285)}))
    assert not enough_matched(ranks, pd.DataFrame({"rank": range(200, 501)}))
    assert not enough_matched(ranks.head(0), ranks.head(0))
