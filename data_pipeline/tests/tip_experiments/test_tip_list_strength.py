from datetime import date

import pandas as pd
import pytest

from elo.config import EloConfig
from elo.models import MatchResult
from tip_experiments.frames import build_frame
from tip_experiments.list_strength import season_end_baselines, season_starts
from tip_experiments.travel import travel_terms


def strengths(rows):
    return pd.DataFrame(rows, columns=["season", "team", "strength"])


def test_baselines_use_only_games_up_to_that_season():
    rows = [(2012, "A", 200.0), (2012, "B", 180.0), (2013, "A", 100.0), (2013, "B", 300.0)]
    full, first = season_end_baselines(strengths(rows), 8), season_end_baselines(strengths(rows[:2]), 8)
    assert full[2012] == first[2012] == {"A": 200.0, "B": 180.0}
    assert full[2013]["A"] < 200


def test_targets_centre_on_1500_and_scale_with_gamma():
    starts = season_starts({2011: {"A": 1.0}, 2012: {"A": 200.0, "B": 180.0}}, gamma=4, carryover=0.7)
    assert set(starts) == {2013}                       # nothing before 2013
    assert starts[2013].carryover == 0.7
    assert starts[2013].targets == {"A": pytest.approx(1540.0), "B": pytest.approx(1460.0)}


def test_frame_has_the_model_inputs():
    def match(mid, day, final):
        return MatchResult(season=2015, round_number=1, is_final=final, home_team="West Coast", away_team="Carlton",
                           home_goals=10, home_behinds=5, away_goals=8, away_behinds=5, match_id=mid,
                           date=date(2015, 4, day), venue="Subiaco")
    matches = [match("a", 1, False), match("b", 7, True)]
    f = build_frame(matches, EloConfig(), None, {"a": 3.0}, travel_terms(matches)).set_index("match_id")
    assert list(f["lineup_diff"]) == [3.0, 0.0]
    assert list(f["target_home_margin"]) == [12, 12]
    assert f.loc["a", "final_vai"] == 0 and f.loc["b", "final_vai"] == f.loc["b", "vai_diff"] > 0
    assert f.loc["b", "long_short"] == -1
