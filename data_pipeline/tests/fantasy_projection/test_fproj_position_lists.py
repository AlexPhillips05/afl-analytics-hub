import pandas as pd
import pytest

from fantasy_projection.lists import current_positions
from fantasy_projection.position_lists import (article_club, article_positions, match_position_list, normalise_name,
                                              update_rows)

SEASON_LIST = pd.DataFrame({
    "player_id": ["n", "j", "c", "s", "t", "b1", "b2"],
    "team": ["Collingwood", "Collingwood", "GWS", "Richmond", "Footscray", "Sydney", "Sydney"],
    "given_name": ["Nick", "Josh", "Callum", "Tom", "Tim", "Jake", "Jordan"],
    "surname": ["Daicos", "Daicos", "Brown", "Sims", "English", "Brown", "Brown"],
    "afl_position": ["MIDFIELDER", "MEDIUM_DEFENDER", "MEDIUM_FORWARD", "RUCK", "RUCK", "KEY_FORWARD", "MIDFIELDER"],
})


def test_article_positions_parse_ruck_and_order():
    assert article_positions("RUCK/FWD") == ["RUC", "FWD"]
    assert article_positions("fwd / def") == ["DEF", "FWD"]      # canonical order, as AFL Fantasy's file lists them
    assert article_positions("MID") == ["MID"]
    assert article_positions("") == [] and article_positions("Unknown") == []


@pytest.mark.parametrize("printed, team", [
    ("COLL", "Collingwood"), ("Coll", "Collingwood"), ("COL", "Collingwood"), ("Collingwood", "Collingwood"),
    ("WB", "Footscray"), ("WBD", "Footscray"), ("Western", "Footscray"), ("Western Bulldogs", "Footscray"),
    ("St K", "St Kilda"), ("NTH", "North Melbourne"), ("PTA", "Port Adelaide"), ("BL", "Brisbane Lions"),
    ("Geelong Cats", "Geelong"), ("Adelaide Crows", "Adelaide"), ("Greater Western Sydney", "GWS"),
    ("Port", "Port Adelaide"), ("Narrm", "Melbourne"), ("Yartapuulti", "Port Adelaide"), ("Nowhere", None),
])
def test_article_club_codes(printed, team):
    assert article_club(printed) == team


def test_normalise_name_drops_accents_middle_initials_and_punctuation():
    assert normalise_name("Callum M. Brown") == normalise_name("Callum Brown")
    assert normalise_name("Noah Roberts-Thompson") == "noahrobertsthompson"
    assert normalise_name("Zoë O'Connor") == "zoeoconnor"


def test_match_by_name_club_and_surname():
    article = pd.DataFrame({
        "player_name": ["Nick Daicos", "Josh Daicos", "Callum M. Brown", "Thomas Sims", "Tim English",
                        "J. Brown", "Nobody Here", "Nick Daicos"],
        "club": ["COLL", "Coll", "GWS", "Rich", "WB", "SYD", "ESS", "Collingwood"],
        "positions": ["DEF/MID", "DEF", "FWD", "RUCK", "RUCK", "FWD", "MID", "DEF/MID"],
    })
    matched, unmatched = match_position_list(article, SEASON_LIST)
    assert matched == {"n": ["DEF", "MID"], "j": ["DEF"], "c": ["FWD"], "s": ["RUC"], "t": ["RUC"]}
    # Two Browns at Sydney with the same initial: ambiguous, so neither; the unknown player is reported
    assert unmatched == ["J. Brown (SYD)", "Nobody Here (ESS)"]


def test_match_falls_back_to_unique_name_when_the_club_differs():
    article = pd.DataFrame({"player_name": ["Tim English"], "club": ["GWS"], "positions": ["RUCK"]})
    assert match_position_list(article, SEASON_LIST)[0] == {"t": ["RUC"]}


def test_article_positions_are_the_base_and_a_fresh_file_overrides():
    lists = SEASON_LIST.iloc[:3]
    fantasy = pd.DataFrame({"fantasy_id": [], "positions": []})
    out = current_positions(lists, fantasy, {}, article={"n": ["DEF", "MID"]}).set_index("player_id")
    assert out.loc["n", "positions"] == ["DEF", "MID"] and not out.loc["n", "fallback"]
    assert out.loc["j", "positions"] == ["DEF"] and out.loc["j", "fallback"]      # not in the article: AFL position
    lists = lists.assign(player_id=["CD_I1", "CD_I2", "CD_I3"])
    fresh = pd.DataFrame({"fantasy_id": [1], "positions": ["MID"]})
    out = current_positions(lists, fresh, {}, article={"CD_I1": ["DEF", "MID"]}).set_index("player_id")
    assert out.loc["CD_I1", "positions"] == ["MID"]                                # the file's mid-season update wins


def test_match_middle_names_suffixes_and_misspelt_surnames():
    lists = pd.DataFrame({"player_id": ["o", "m", "d"], "team": ["Gold Coast", "Essendon", "Essendon"],
                          "given_name": ["Hewago", "Rhett", "Alwyn"], "surname": ["Oea", "Montgomerie", "Davey"],
                          "afl_position": ["MEDIUM_FORWARD"] * 3})
    article = pd.DataFrame({"player_name": ["Hewago Paul Oea", "Rhett Mongomerie", "Alwyn Davey Jnr", "Rhett Smith"],
                            "club": ["GCS", "ESS", "Ess", "ESS"], "positions": ["FWD", "DEF", "FWD", "MID"]})
    matched, unmatched = match_position_list(article, lists)
    assert matched == {"o": ["FWD"], "m": ["DEF"], "d": ["FWD"]}
    assert unmatched == ["Rhett Smith (ESS)"]                                       # not close enough to Montgomerie


TWO_BAILEYS = pd.DataFrame({
    "player_id": ["wb", "wce"], "team": ["Footscray", "West Coast"], "given_name": ["Bailey", "Bailey J."],
    "surname": ["Williams", "Williams"], "afl_position": ["MEDIUM_DEFENDER", "RUCK"],
})


def test_a_listed_middle_initial_does_not_hand_his_row_to_a_namesake():
    article = pd.DataFrame({"player_name": ["Bailey Williams", "Bailey J. Williams"], "club": ["WBD", "WCE"],
                            "positions": ["DEF", "RUC/FWD"]})
    matched, unmatched = match_position_list(article, TWO_BAILEYS)
    assert matched == {"wb": ["DEF"], "wce": ["RUC", "FWD"]} and unmatched == []


def test_update_rows_take_the_new_positions_and_check_the_third_column_either_way():
    update = pd.DataFrame({
        "player_name": ["Nick Daicos", "Josh Daicos", "Tom Sims", "Nobody Here"],
        "club": ["Collingwood", "Collingwood", "Richmond", "Carlton"],
        "old_positions": ["MID", "DEF", "MID", "FWD"],      # Nick: his old line; Josh: the one added; Tom: neither
        "positions": ["MID/FWD", "DEF/MID", "RUC/FWD", "MID/FWD"],
    })
    held = {"n": ["MID"], "j": ["MID"], "s": ["RUC"]}
    rows, unmatched, disagree = update_rows(update, SEASON_LIST, held)
    assert dict(zip(rows["player_id"], rows["positions"])) == {"n": ["MID", "FWD"], "j": ["DEF", "MID"],
                                                               "s": ["RUC", "FWD"]}
    assert (~rows["fallback"]).all()
    assert unmatched == ["Nobody Here (Carlton)"]
    assert disagree == ["Tom Sims: held RUC, article says MID -> RUC/FWD"]
