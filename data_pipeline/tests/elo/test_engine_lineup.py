import dataclasses
from datetime import date

import pandas as pd
import pytest

from elo.config import EloConfig
from elo.engine import EloEngine
from elo.models import MatchResult


def match(i, home="A", away="B", hg=12, ag=8, diff=0.0, season=2015):
    return MatchResult(season=season, round_number=i, is_final=False, home_team=home, away_team=away,
                       home_goals=hg, home_behinds=8, away_goals=ag, away_behinds=8, match_id=f"m{i}",
                       date=date(season, 3, 1 + i), venue=None, lineup_diff=diff)


def test_beta_zero_is_todays_engine_even_with_lineup_diffs():
    plain = EloEngine(EloConfig()).process_matches([match(1), match(2, "B", "A")])
    with_diffs = EloEngine(EloConfig()).process_matches([match(1, diff=30.0), match(2, "B", "A", diff=-10.0)])
    pd.testing.assert_frame_equal(plain, with_diffs)
    assert (with_diffs["lineup_shift"] == 0.0).all()


def test_a_stronger_home_lineup_raises_expectation_and_shrinks_the_win_gain():
    config = dataclasses.replace(EloConfig(), lineup_beta=2.0)
    flat = EloEngine(config).process_matches([match(1)]).iloc[0]
    strong = EloEngine(config).process_matches([match(1, diff=25.0)]).iloc[0]
    assert strong["lineup_shift"] == pytest.approx(50.0)
    assert strong["expected_home_win_prob"] == pytest.approx(1 / (1 + 10 ** (-50 / 400)))
    assert flat["expected_home_win_prob"] == pytest.approx(0.5)
    assert 0 < strong["rating_change"] < flat["rating_change"]


def test_a_weaker_lineup_losing_costs_less():
    config = dataclasses.replace(EloConfig(), lineup_beta=2.0)
    full = EloEngine(config).process_matches([match(1, hg=8, ag=12)]).iloc[0]
    short = EloEngine(config).process_matches([match(1, hg=8, ag=12, diff=-25.0)]).iloc[0]
    assert full["rating_change"] < short["rating_change"] < 0


def test_predict_is_unchanged_by_lineup_beta():
    a = EloEngine(EloConfig())
    b = EloEngine(dataclasses.replace(EloConfig(), lineup_beta=5.0))
    a.process_matches([match(1)])
    b.process_matches([match(1)])            # lineup_diff 0: same ratings
    assert a.predict("A", "B", None, 2015) == b.predict("A", "B", None, 2015)
