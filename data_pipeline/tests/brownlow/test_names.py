import pandas as pd
import pytest

from brownlow import names
from brownlow.names import club_team, find_player, map_coaches_team, normalise, strip_club_code

TEAM = pd.DataFrame({
    "player_id": ["p1", "p2", "p3", "p4", "p5"],
    "given_name": ["Lachie", "Callum", "Josh", "Jordan", "Jack"],
    "surname": ["Neale", "Ah Chee", "Kelly", "De Goey", "Kelly"],
})


def test_normalise_and_strip_club_code():
    assert normalise("Callum Ah Chee") == "callumahchee"
    assert normalise("Shaun O'Meara-Smith") == "shaunomearasmith"
    assert normalise("Zoë") == "zoe"
    assert strip_club_code("Justin McInerney (SYD)") == "Justin McInerney"
    assert strip_club_code("Will Ashcroft (BL)") == "Will Ashcroft"


def test_coaches_team_names_map_to_afl_tables_names():
    assert map_coaches_team("GWS Giants") == "GWS"
    assert map_coaches_team("Western Bulldogs") == "Footscray"
    with pytest.raises(ValueError, match="Tasmania Devils"):
        map_coaches_team("Tasmania Devils")


def test_exact_full_name_including_multi_word_surnames():
    assert find_player("Callum Ah Chee", TEAM) == "p2"
    assert find_player("Jordan De Goey", TEAM) == "p4"
    assert find_player("Josh Kelly", TEAM) == "p3"


def test_surname_and_first_initial_when_the_first_name_differs():
    assert find_player("Lachlan Neale", TEAM) == "p1"
    assert find_player("Jordy De Goey", TEAM) == "p4"


def test_ambiguous_or_unknown_names_return_none():
    assert find_player("J Kelly", TEAM) is None        # Josh and Jack Kelly
    assert find_player("Nick Daicos", TEAM) is None


def test_alias_table_is_the_last_resort(monkeypatch):
    monkeypatch.setitem(names.NAME_ALIASES, "bigboy", "lachieneale")
    assert find_player("Big Boy", TEAM) == "p1"


def test_club_codes_name_the_team():
    assert club_team("Josh Kennedy (SYD)") == "Sydney"
    assert club_team("Bailey Smith (WB)") == "Footscray"
    assert club_team("No Code") is None and club_team("Someone (XYZ)") is None


def test_known_aliases_link():
    team = pd.DataFrame({"player_id": ["r1"], "given_name": ["Malcolm"], "surname": ["Rosas"]})
    assert find_player("Malcolm Rosas Jr", team) == "r1"


def test_the_initial_rule_needs_compatible_given_names():
    team = pd.DataFrame({"player_id": ["a", "b", "c", "d"], "given_name": ["Jack", "Lachlan", "William", "Cameron"],
                         "surname": ["Xu", "Neale", "Rioli", "Rayner"]})
    assert find_player("Josh Xu", team) is None                 # Josh is not Jack
    assert find_player("Josh P. Xu", team) is None
    assert find_player("Lachie Neale", team) == "b"             # share "lac"
    assert find_player("Willie Rioli", team) == "c"             # share "wil"
    assert find_player("Cam Rayner", team) == "d"               # prefix
    josh = pd.DataFrame({"player_id": ["j"], "given_name": ["Josh"], "surname": ["Kelly"]})
    assert find_player("Josh P. Kelly", josh) == "j"            # prefix
