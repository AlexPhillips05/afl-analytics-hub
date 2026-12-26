from datetime import date

import pytest

from market.link import FixtureKey, MarketRow, link_market_tips


def fixture(fid, season, day, home, away):
    return FixtureKey(fixture_id=fid, season=season, local_date=date.fromisoformat(day), home_team=home, away_team=away)


def tip(game_id, year, when, hteam, ateam, hconfidence, hmargin=None):
    return MarketRow(game_id=game_id, year=year, date=when, hteam=hteam, ateam=ateam, hconfidence=hconfidence,
                     hmargin=hmargin)


def test_maps_squiggle_names_and_scales_the_chance():
    fixtures = [fixture("F1", 2025, "2025-03-16", "Footscray", "GWS")]
    linked, unmatched = link_market_tips(
        [tip(1, 2025, "2025-03-16 15:20:00", "Western Bulldogs", "Greater Western Sydney", 62.5, 9.5)], fixtures)

    assert unmatched == []
    assert len(linked) == 1
    row = linked[0]
    assert (row.fixture_id, row.squiggle_game_id) == ("F1", 1)
    assert row.home_win_prob == pytest.approx(0.625)
    assert row.pred_home_margin == pytest.approx(9.5)


def test_swapped_home_and_away_flips_the_chance_and_margin():
    fixtures = [fixture("F1", 2025, "2025-04-25", "Essendon", "Collingwood")]
    linked, _ = link_market_tips([tip(2, 2025, "2025-04-25 15:20:00", "Collingwood", "Essendon", 70.0, 20.0)], fixtures)

    assert linked[0].home_win_prob == pytest.approx(0.30)
    assert linked[0].pred_home_margin == pytest.approx(-20.0)


def test_two_meetings_in_a_season_go_to_the_nearest_date():
    fixtures = [fixture("F-early", 2025, "2025-04-05", "Sydney", "Geelong"),
                fixture("F-late", 2025, "2025-07-19", "Geelong", "Sydney")]
    linked, _ = link_market_tips([tip(3, 2025, "2025-07-19 19:40:00", "Geelong", "Sydney", 55.0),
                                  tip(4, 2025, "2025-04-05 13:45:00", "Sydney", "Geelong", 51.0)], fixtures)

    assert {r.squiggle_game_id: r.fixture_id for r in linked} == {3: "F-late", 4: "F-early"}


def test_a_game_more_than_three_days_from_any_fixture_or_with_an_unknown_club_is_unmatched():
    fixtures = [fixture("F1", 2025, "2025-03-16", "Sydney", "Geelong")]
    far = tip(5, 2025, "2025-03-21 19:40:00", "Sydney", "Geelong", 50.0)
    unknown = tip(6, 2025, "2025-03-16 19:40:00", "Tasmania", "Geelong", 50.0)
    linked, unmatched = link_market_tips([far, unknown], fixtures)

    assert linked == []
    assert unmatched == [far, unknown]


def test_missing_chance_is_skipped_and_missing_margin_kept_as_none():
    fixtures = [fixture("F1", 2025, "2025-03-16", "Sydney", "Geelong"), fixture("F2", 2025, "2025-03-17", "Carlton", "Richmond")]
    linked, unmatched = link_market_tips([tip(7, 2025, "2025-03-16 19:40:00", "Sydney", "Geelong", None),
                                          tip(8, 2025, "2025-03-17 19:40:00", "Carlton", "Richmond", 40.0, None)], fixtures)

    assert [(r.fixture_id, r.pred_home_margin) for r in linked] == [("F2", None)]
    assert unmatched == []   # no chance means nothing to show, not a linking failure
