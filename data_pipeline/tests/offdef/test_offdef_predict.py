import dataclasses
from datetime import date

import pandas as pd
import pytest

from elo.models import MatchResult
from offdef.config import OffDefConfig
from offdef.engine import OffDefEngine


def match(i, season, home="Carlton", away="Sydney", hg=12, ag=8, venue="M.C.G."):
    return MatchResult(season=season, round_number=i, is_final=False, home_team=home, away_team=away, home_goals=hg,
                       home_behinds=8, away_goals=ag, away_behinds=10, match_id=f"{season}-{i}",
                       date=date(season, 4, 1 + i), venue=venue)


MATCHES = [match(1, 2019), match(2, 2019, "Sydney", "Carlton", 15, 9, "S.C.G."), match(1, 2020), match(1, 2021)]


def test_predict_matches_what_processing_the_game_computes():
    full = OffDefEngine().process_matches(MATCHES)
    engine = OffDefEngine()
    engine.process_matches(MATCHES[:2])
    before = (dict(engine.att), engine.league_avg, engine._current_season)
    for season, row in ((2020, full.iloc[2]),):
        p = engine.predict("Carlton", "Sydney", "M.C.G.", season)      # next season: carried over on a copy
        assert p == {k: pytest.approx(row[k]) for k in ("exp_home", "exp_away", "league_avg")}
    assert (engine.att, engine.league_avg, engine._current_season) == before
    with pytest.raises(ValueError, match="2018"):
        engine.predict("Carlton", "Sydney", "M.C.G.", 2018)


def test_scale_is_off_by_default_and_lifts_only_its_season():
    plain = OffDefEngine().process_matches(MATCHES)
    pd.testing.assert_frame_equal(plain, OffDefEngine(OffDefConfig(season_scale=((2020, 1.0),))).process_matches(MATCHES))
    scaled = OffDefEngine(dataclasses.replace(OffDefConfig(), season_scale=((2020, 1.25),))).process_matches(MATCHES)
    pd.testing.assert_frame_equal(plain.iloc[:2], scaled.iloc[:2])
    assert scaled["obs_home"].iloc[2] == pytest.approx(1.25 * plain["obs_home"].iloc[2])
    assert scaled["league_avg"].iloc[3] > plain["league_avg"].iloc[3]
    assert scaled["home_score"].iloc[2] == plain["home_score"].iloc[2]      # the recorded score is the real one
