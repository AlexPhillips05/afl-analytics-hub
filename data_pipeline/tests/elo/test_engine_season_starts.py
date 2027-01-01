from datetime import date

import pandas as pd
import pytest

from elo.config import EloConfig
from elo.engine import EloEngine, SeasonStart
from elo.history import build_history
from elo.models import MatchResult


def match(i, season, home="A", away="B", hg=12, ag=8):
    return MatchResult(season=season, round_number=i, is_final=False, home_team=home, away_team=away, home_goals=hg,
                       home_behinds=8, away_goals=ag, away_behinds=8, match_id=f"{season}-{i}",
                       date=date(season, 3, 1 + i))


MATCHES = [match(1, 2015), match(2, 2015, "B", "A"), match(1, 2016), match(2, 2016, "B", "A", 9, 14)]
CONFIG = EloConfig(carryover=0.8)


def test_targets_of_1500_at_the_same_carryover_change_nothing():
    same = {2016: SeasonStart(0.8, {"A": 1500.0, "B": 1500.0})}
    pd.testing.assert_frame_equal(build_history(MATCHES, CONFIG), build_history(MATCHES, CONFIG, same))


def test_a_rating_is_pulled_towards_its_target():
    engine = EloEngine(CONFIG, {2016: SeasonStart(0.5, {"A": 1600.0})})
    engine.process_matches(MATCHES[:2])
    a, b = engine.ratings["A"], engine.ratings["B"]
    after = engine.ratings_for_season(2016)
    assert after["A"] == pytest.approx(1600 + 0.5 * (a - 1600))
    assert after["B"] == pytest.approx(1500 + 0.5 * (b - 1500))    # no target: the average
    assert engine.predict("A", "B", None, 2016)["home_rating"] == pytest.approx(after["A"])
    assert engine.ratings["A"] == a                                 # neither call changes the engine


def test_a_season_without_an_entry_keeps_the_config_rule():
    engine = EloEngine(CONFIG, {2020: SeasonStart(0.5, {})})
    engine.process_matches(MATCHES[:2])
    assert engine.ratings_for_season(2016) == ratings_after_2015()


def ratings_after_2015():
    engine = EloEngine(CONFIG)
    engine.process_matches(MATCHES[:2])
    return engine.ratings_for_season(2016)
