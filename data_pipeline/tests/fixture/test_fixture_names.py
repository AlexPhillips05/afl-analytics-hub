import pytest

from elo.venues import TEAM_STATE, VENUE_STATE
from fixture.names import AFL_API_TEAMS, AFL_API_VENUES, map_team, map_venue


def test_known_names_map_to_afl_tables_names():
    assert map_team("Western Bulldogs") == "Footscray"
    assert map_team("GWS GIANTS") == "GWS"
    assert map_venue("Marvel Stadium") == "Docklands"
    assert map_venue("MCG") == "M.C.G."


def test_every_mapped_name_exists_in_elo_venues():
    assert set(AFL_API_TEAMS.values()) == set(TEAM_STATE)          # all 18 clubs, each once
    assert set(AFL_API_VENUES.values()) <= set(VENUE_STATE)


def test_venue_to_be_confirmed_is_none():
    assert map_venue("To Be Confirmed") is None


def test_unknown_names_raise_naming_the_value():
    with pytest.raises(ValueError, match="Tasmania Devils"):
        map_team("Tasmania Devils")
    with pytest.raises(ValueError, match="New Stadium"):
        map_venue("New Stadium")
