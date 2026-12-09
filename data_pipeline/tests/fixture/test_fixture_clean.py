from datetime import date, datetime, timezone

import pandas as pd
import pytest

from fixture.clean import clean_fixture, is_final_round


def _raw(**overrides):
    row = dict(id=1, provider_id="CD_M20270140101", season=2027, round_number=1, round_name="Round 1",
               round_abbreviation="Rd 1", utc_start_time=pd.Timestamp("2027-03-17T08:30:00", tz="UTC"),
               status="SCHEDULED", home_team="Sydney Swans", away_team="Geelong Cats", venue="SCG",
               venue_timezone="Australia/Sydney")
    row.update(overrides)
    return row


def test_clean_maps_names_and_fields():
    [g] = clean_fixture(pd.DataFrame([_raw()]))

    assert (g.id, g.season, g.round_number, g.round_name) == ("CD_M20270140101", 2027, 1, "Round 1")
    assert (g.home_team, g.away_team, g.venue) == ("Sydney", "Geelong", "S.C.G.")
    assert g.start_time == datetime(2027, 3, 17, 8, 30, tzinfo=timezone.utc)
    assert g.time_confirmed and not g.is_final


def test_local_date_is_the_date_at_the_venue():
    # 13:40 UTC on 4 April is 00:40 on 5 April in Melbourne (AEDT, UTC+11) but 21:40 on 4 April in Perth.
    start = pd.Timestamp("2026-04-04T13:40:00", tz="UTC")
    melbourne, perth = clean_fixture(pd.DataFrame([
        _raw(id=1, provider_id="a", utc_start_time=start, venue="MCG", venue_timezone="Australia/Melbourne"),
        _raw(id=2, provider_id="b", utc_start_time=start, venue="Optus Stadium", venue_timezone="Australia/Perth"),
    ]))

    assert melbourne.local_date == date(2026, 4, 5)
    assert perth.local_date == date(2026, 4, 4)


def test_placeholder_finals_are_skipped_but_provisional_games_are_kept():
    games = clean_fixture(pd.DataFrame([
        _raw(id=1, provider_id="final", status="PLACEHOLDER", home_team="Winner of QF1", away_team="1st",
             venue="To Be Confirmed", round_abbreviation="PF", round_name="Preliminary Finals"),
        _raw(id=2, provider_id="rd20", status="PLACEHOLDER", round_number=20, round_abbreviation="Rd 20"),
    ]))

    assert [g.id for g in games] == ["rd20"]
    assert not games[0].time_confirmed


def test_unknown_team_in_a_scheduled_game_raises():
    with pytest.raises(ValueError, match="Tasmania Devils"):
        clean_fixture(pd.DataFrame([_raw(home_team="Tasmania Devils")]))


@pytest.mark.parametrize("abbreviation, final", [
    ("OR", False), ("Rd 1", False), ("Rd 24", False),
    ("WF", True), ("QE", True), ("FW1", True), ("SF", True), ("PF", True), ("GF", True),
])
def test_is_final_round(abbreviation, final):
    assert is_final_round(abbreviation) is final
