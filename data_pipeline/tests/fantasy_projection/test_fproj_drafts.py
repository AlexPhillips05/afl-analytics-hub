"""Draft entries matched to players."""
import pandas as pd

from fantasy_projection.drafts import clean_name, entry_kind, match_entries

SQUADS = pd.DataFrame([
    (2015, "P1", "Christian", "Petracca", "Melbourne"), (2016, "P1", "Christian", "Petracca", "Melbourne"),
    (2019, "P2", "Jack", "Mayo", "Essendon"), (2015, "P3", "Sam", "Smith", "Carlton"),
    (2015, "P4", "Sam", "Smith", "Richmond"), (2017, "P5", "Late", "Lister", "Western Bulldogs")],
    columns=["season", "player_id", "given_name", "surname", "team"])


def _raw(*rows):
    return pd.DataFrame(rows, columns=["year", "section", "pick", "player_name", "club"])


def test_kind_and_name():
    assert entry_kind("2026 mid-season rookie draft") == "mid_season"
    assert [entry_kind(s) for s in ("2014 national draft", "2015 rookie draft", "2013 pre-season draft",
                                    "Category B rookie selections")] == ["national", "rookie", "pre_season", "other"]
    assert clean_name("Christian Petracca*[12]") == "Christian Petracca"


def test_matches_by_name_and_club_on_the_first_list():
    out, unmatched = match_entries(_raw((2014, "2014 national draft", 2, "Christian Petracca*", "Melbourne"),
                                        (2014, "2014 national draft", 30, "Sam Smith", "Richmond"),
                                        (2019, "Mid-season rookie draft", 5, "Jack Mayo", "Essendon"),
                                        (2015, "2015 national draft", 60, "Late Lister", "Western Bulldogs")), SQUADS)
    assert out["player_id"].tolist() == ["P1", "P4", "P2", "P5"] and out["pick"].tolist() == [2, 30, 5, 60]
    assert out["kind"].tolist() == ["national", "national", "mid_season", "national"] and not unmatched


def test_passes_are_dropped_and_unknown_names_listed():
    out, unmatched = match_entries(_raw((2014, "2014 national draft", 70, "Passed", "Carlton"),
                                        (2014, "2014 national draft", 71, "No Body", "Carlton")), SQUADS)
    assert out.empty and unmatched == ["2014 No Body (Carlton)"]


def test_printed_names_that_differ_from_the_list():
    squads = pd.DataFrame([
        (2019, "P1", "Lachlan", "Young", "Western Bulldogs"), (2019, "P2", "Lewis", "Young", "Western Bulldogs"),
        (2027, "P3", "Gus", "White", "Port Adelaide"), (2012, "P5", "Sam", "Michael", "Brisbane Lions")],
        columns=["season", "player_id", "given_name", "surname", "team"])
    out, unmatched = match_entries(_raw(
        (2018, "2019 rookie draft", 6, "Lachie Young", "Western Bulldogs"),
        (2026, "2026 national draft", 47, "Angus White", "Port Adelaide"),
        (2011, "2012 rookie draft", 96, "Sam MichaelQueensland priority selection", "Brisbane Lions")), squads)
    assert out["player_id"].tolist() == ["P1", "P3", "P5"] and not unmatched


def test_a_hand_checked_name_only_applies_to_its_own_year():
    squads = pd.DataFrame([(2022, "P1", "Gus", "White", "Port Adelaide")],
                          columns=["season", "player_id", "given_name", "surname", "team"])
    out, unmatched = match_entries(_raw((2021, "2021 national draft", 9, "Angus White", "Port Adelaide")), squads)
    assert out.empty and unmatched == ["2021 Angus White (Port Adelaide)"]


def test_looks_on_the_second_list_when_not_on_the_first():
    squads = pd.DataFrame([(2020, "P1", "Other", "Player", "Carlton"), (2021, "P2", "Late", "Starter", "Carlton")],
                          columns=["season", "player_id", "given_name", "surname", "team"])
    out, unmatched = match_entries(_raw((2019, "2019 national draft", 40, "Late Starter", "Carlton")), squads)
    assert out["player_id"].tolist() == ["P2"] and not unmatched
