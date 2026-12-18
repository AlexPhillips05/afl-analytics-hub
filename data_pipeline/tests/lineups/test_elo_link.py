from datetime import date

import pandas as pd

from elo.models import MatchResult
from lineups.elo_link import match_lineup_diffs, with_lineup_diffs
from lineups.model import LineupSettings
from lineups.values import ValueSettings


def m(i, home="A", away="B"):
    return MatchResult(season=2013, round_number=i, is_final=False, home_team=home, away_team=away, home_goals=10,
                       home_behinds=5, away_goals=9, away_behinds=5, match_id=f"m{i}", date=date(2013, 3, i))


def test_with_lineup_diffs_attaches_by_match_id_and_defaults_to_zero():
    out = with_lineup_diffs([m(1), m(2)], {"m2": -7.5})
    assert [x.lineup_diff for x in out] == [0.0, -7.5]
    assert out[0].home_team == "A"


def test_match_lineup_diffs_are_home_minus_away_deltas():
    rows = []
    for mid, d in (("m1", "2013-03-01"), ("m2", "2013-03-08")):
        for team in ("A", "B"):
            for p in range(22):
                pid = "A99" if (mid == "m2" and team == "A" and p == 0) else f"{team}{p}"
                rows.append(dict(match_id=mid, season=2013, date=d, team=team, player_id=pid, position="C",
                                 rating_points=10.0))
    games = pd.DataFrame(rows)
    settings = LineupSettings(ValueSettings(half_life=1e9, shrink=0.0), baseline_half_life=1e9)
    diffs = match_lineup_diffs(games, [m(1), m(2)], settings, replacement=5.0)
    assert diffs["m1"] == 0.0
    assert diffs["m2"] < 0          # A replaced an established player with a debutant
