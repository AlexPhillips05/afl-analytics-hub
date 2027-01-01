from datetime import date

import numpy as np
import pytest

from elo.engine import EloEngine
from elo.models import MatchResult
from elo.tuned import TUNED_CONFIG
from ladder.finals import GRAND_FINAL, WEEK_ONE, WILDCARD, FinalsInputs
from ladder.finals_state import (Tip, club_gaps, club_lineups, finals_inputs, finals_points, weeks_played)
from ladder.simulate import Remaining, simulate, simulate_season

TEAMS = ["Adelaide", "Brisbane Lions", "Carlton", "Collingwood", "Essendon", "Fremantle", "Geelong", "Gold Coast",
         "Hawthorn", "Melbourne"]
ZERO = (np.zeros((10, 10)), np.zeros((10, 10)))


def match(home, away, hg=10, ag=8, code="R1", rnd=1, season=2026, day=date(2026, 3, 1), venue="M.C.G."):
    return MatchResult(season=season, round_number=rnd, is_final=not code.startswith("R"), home_team=home,
                       away_team=away, home_goals=hg, home_behinds=5, away_goals=ag, away_behinds=5,
                       match_id=f"{day}-{home}", date=day, venue=venue, round_code=code)


def tip(rnd, home, away, prob=0.6, h=0.0, a=0.0, played=False):
    return Tip(rnd, home, away, prob, h, a, played)


def test_gaps_match_the_engines_own_prediction():
    engine = EloEngine(TUNED_CONFIG)
    engine.process_matches([match("Geelong", "Fremantle")])
    for season in (2026, 2027):      # 2027: last season's ratings carried over once
        host, final = club_gaps(engine, TEAMS, season)
        for gaps, venue in ((host, "Perth Stadium"), (final, "M.C.G.")):
            p = engine.predict("Fremantle", "Geelong", venue, season)
            expected = p["home_rating"] + p["home_vai"] - p["away_rating"] - p["away_vai"]
            assert gaps[TEAMS.index("Fremantle"), TEAMS.index("Geelong")] == pytest.approx(expected)
        assert np.all(np.diag(host) == 0)


def test_a_clubs_lineup_is_the_mean_of_its_unplayed_games_else_its_latest_tip():
    tips = [tip(1, "Geelong", "Carlton", h=-50, a=-9, played=True), tip(2, "Carlton", "Geelong", h=-20, a=10),
            tip(3, "Geelong", "Hawthorn", h=30), tip(0, "Essendon", "Adelaide", h=5, played=True),
            tip(1, "Essendon", "Adelaide", h=7, a=-3, played=True)]
    assert club_lineups(tips) == {"Geelong": 20, "Carlton": -20, "Hawthorn": 0, "Essendon": 7, "Adelaide": -3}


def test_inputs_shift_gaps_by_lineups_and_read_drawn_and_played_finals():
    finals = [match("Geelong", "Melbourne", code="WF"), match("Hawthorn", "Carlton", 8, 10, code="EF"),
              match("Geelong", "Hawthorn", 9, 9, code="GF")]
    tips = [tip(24, "Carlton", "Essendon"), tip(26, "Carlton", "Essendon", prob=0.5), tip(40, "Carlton", "Essendon")]
    got = finals_inputs(2026, TEAMS, ZERO, {"Geelong": 30.0}, 24, tips, finals)
    g, c, e, h, m = (TEAMS.index(t) for t in ("Geelong", "Carlton", "Essendon", "Hawthorn", "Melbourne"))
    assert got.gap[g, c] == 30 and got.gap[c, g] == -30 and got.grand_final_gap[g, c] == 30
    assert got.tips == {(WEEK_ONE, c, e): 0.0}                        # round 26 = the second finals week
    assert got.results == {(WILDCARD, g, m): g, (WEEK_ONE, c, h): c}  # a drawn Grand Final decides nothing
    assert (GRAND_FINAL, g, h) not in got.results
    assert finals_inputs(2026, TEAMS, ZERO, {}, None, tips).tips == {}   # home-and-away games still to come


def test_weeks_played_counts_from_the_wildcard_round_since_2026():
    assert weeks_played(2026, []) == 0
    assert weeks_played(2026, [match("Geelong", "Melbourne", code="WF")]) == 1
    assert weeks_played(2026, [match("Geelong", "Melbourne", code="QF")]) == 2
    assert weeks_played(2025, [match("Geelong", "Melbourne", code="GF")]) == 4


def test_finals_points_hold_only_what_had_been_played():
    games = [match("Geelong", "Carlton"), match("Hawthorn", "Carlton", rnd=2, code="R2", day=date(2026, 3, 8)),
             match("Geelong", "Hawthorn", rnd=3, code="WF", day=date(2026, 9, 1)),
             match("Geelong", "Carlton", rnd=3, code="GF", day=date(2026, 9, 20))]
    points = list(finals_points(games, TUNED_CONFIG, {2026}))
    assert [(p.after_round, len(p.finals), p.as_of) for p in points][:2] == [(2, 0, date(2026, 3, 8)),
                                                                            (3, 1, date(2026, 9, 1))]
    assert (points[-1].after_round, len(points[-1].finals)) == (7, 2)
    assert len(points[-1].played) == 2
    before = EloEngine(TUNED_CONFIG)
    before.process_matches(games[:2])
    assert np.array_equal(points[0].gaps[0], club_gaps(before, points[0].teams, 2026)[0])


def test_playing_the_finals_leaves_the_ladder_projection_as_it_was():
    remaining = [Remaining(h, a, 0.55, 4.0) for h in TEAMS for a in TEAMS if h != a]
    args = ([], remaining, TEAMS, 8, 165.0)
    ladder, chances = simulate_season(*args, FinalsInputs(*ZERO), simulations=500, sigma=110, slope=0.13)
    assert ladder == simulate(*args, simulations=500, sigma=110, slope=0.13)
    for p, c in zip(ladder, chances):
        assert (p.finals, p.top4) == pytest.approx((c.finals, c.top4))
