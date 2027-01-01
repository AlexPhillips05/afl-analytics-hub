from datetime import date

import pytest

from elo.models import MatchResult
from elo.venues import TEAM_STATE, VENUE_STATE
from tip_experiments.distance import GROUNDS, HOMES, trip_km
from tip_experiments.travel import LONG_KM, TRAVEL_TERMS, travel_terms


def match(mid, day, home, away, venue, season=2015):
    return MatchResult(season=season, round_number=1, is_final=False, home_team=home, away_team=away, home_goals=1,
                       home_behinds=0, away_goals=0, away_behinds=0, match_id=mid, date=date(season, 4, day), venue=venue)


def test_every_ground_and_club_has_coordinates():
    assert set(GROUNDS) == set(VENUE_STATE)
    assert set(HOMES) == set(TEAM_STATE)


def test_known_distances():
    assert trip_km("Collingwood", "Perth Stadium") == pytest.approx(2720, abs=40)
    assert trip_km("Collingwood", "S.C.G.") == pytest.approx(713, abs=20)
    assert trip_km("Collingwood", "Gabba") >= LONG_KM > trip_km("Sydney", "Adelaide Oval")
    with pytest.raises(ValueError, match="Nowhere"):
        trip_km("Collingwood", "Nowhere")


def test_first_game_has_no_terms_even_after_a_long_trip_last_season():
    t = travel_terms([match("a", 20, "West Coast", "Carlton", "Subiaco", 2014),
                      match("b", 1, "West Coast", "Carlton", "Subiaco", 2015)])
    assert (t.loc["b"] == 0).all()


def test_long_trip_on_short_rest_counts_against_the_away_side():
    games = [match("a", 1, "Carlton", "Richmond", "M.C.G."), match("b", 7, "West Coast", "Carlton", "Subiaco")]
    t = travel_terms(games)
    assert t.loc["b", "long_short"] == -1          # away side travelled: home minus away
    assert t.loc["b", "long_after_away"] == 0
    games[1] = match("b", 8, "West Coast", "Carlton", "Subiaco")
    assert travel_terms(games).loc["b", "long_short"] == 0     # 7 days


def test_long_trip_after_an_interstate_game_overlaps_with_short_rest():
    t = travel_terms([match("a", 1, "Sydney", "Carlton", "S.C.G."), match("b", 7, "West Coast", "Carlton", "Subiaco")])
    assert t.loc["b", "long_after_away"] == -1 and t.loc["b", "long_short"] == -1


def test_home_soon_after_a_long_trip():
    t = travel_terms([match("a", 1, "West Coast", "Carlton", "Subiaco"), match("b", 7, "Carlton", "Essendon", "M.C.G.")])
    assert t.loc["b", "home_after_long"] == 1
    assert t.loc["b", ["long_short", "long_after_away"]].eq(0).all()
    assert tuple(t.columns) == TRAVEL_TERMS
