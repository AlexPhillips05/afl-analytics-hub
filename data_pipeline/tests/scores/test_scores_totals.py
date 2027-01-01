import dataclasses
from datetime import date, timedelta

import numpy as np
import pandas as pd
import pytest

from elo.models import MatchResult
from offdef.config import OffDefConfig
from scores.totals import GRIDS, GROUND_SHRINK, Totals, TotalsFit, fit_totals

HOME = {"Carlton": "M.C.G.", "West Coast": "Subiaco", "Sydney": "S.C.G.", "Brisbane Lions": "Gabba"}
LIFT = {"Carlton": 4, "West Coast": -4, "Sydney": 4, "Brisbane Lions": -4}     # goals in a club's games, either side


def league(first=2008, last=2016, rounds=14, seed=0):
    rng = np.random.default_rng(seed)
    out = []
    for season in range(first, last + 1):
        for r in range(rounds):
            o = list(rng.permutation(list(HOME)))
            for h, a in (o[:2], o[2:]):
                mean = 12 + (LIFT[h] + LIFT[a]) / 4
                hg, ag = (int(x) for x in np.maximum(rng.normal(mean, 2, 2), 1))
                out.append(MatchResult(season=season, round_number=r, is_final=False, home_team=h, away_team=a,
                                       home_goals=hg, home_behinds=10, away_goals=ag, away_behinds=10,
                                       match_id=f"{season}-{r}-{h}", date=date(season, 3, 20) + timedelta(days=7 * r),
                                       venue=HOME[h]))
    return out


SMALL = {"k_late": (0.05, 0.1), "league_half_life": (200.0, 400.0)}
FIT = TotalsFit(OffDefConfig(), b=0.8, naive_half_life=400.0, at_grid_edge=())


def test_grids_leave_out_home_points():
    assert "label_pts" not in GRIDS and "state_pts" not in GRIDS and "league_half_life" in GRIDS


def test_total_is_the_league_level_plus_the_clubs_share():
    f = Totals(FIT, league()).frame
    np.testing.assert_allclose(f["total"], f["league"] + 0.8 * f["dev"])
    assert f["actual"].iloc[0] == league()[0].home_score + league()[0].away_score


def test_later_games_change_nothing():
    m = league()
    full, part = Totals(FIT, m).frame, Totals(FIT, m[:150]).frame
    pd.testing.assert_frame_equal(full.iloc[:150], part)


def test_ground_effect_by_hand_and_unseen_ground():
    m = league()[:3]
    t = Totals(FIT, m)
    f = t.frame
    first_at = f.groupby("venue").cumcount() == 0
    assert (f.loc[first_at, "ground"] == 0).all()
    venue = f["venue"].iloc[0]
    same = f[f["venue"] == venue]
    expected = (same["actual"] - same["total"]).sum() / (len(same) + GROUND_SHRINK)
    assert t.ground_effect(venue) == pytest.approx(expected)
    assert t.ground_effect("Wellington") == 0 and t.ground_effect(None) == 0


def test_2020_never_feeds_the_ground_effect():
    m = [dataclasses.replace(x, season=2020, date=x.date.replace(year=2020)) for x in league(2016, 2016)]
    assert Totals(FIT, m).ground_effect("M.C.G.") == 0


def test_predict_matches_the_frame():
    m = league()
    target, before = m[120], m[:120]
    row = Totals(FIT, m).frame.iloc[120]
    t = Totals(FIT, before)
    assert t.predict(target.home_team, target.away_team, target.venue, target.season) == pytest.approx(row["total"])
    assert t.predict(target.home_team, target.away_team, target.venue, target.season, ground=True) == pytest.approx(
        row["total"] + row["ground"])


def test_a_fit_learns_which_clubs_play_high_scoring_games():
    m = league()
    fit = fit_totals(m, 2010, 2014, SMALL)
    assert fit.b > 0.3
    f = Totals(fit, m).frame
    late = f[f["season"] >= 2015]
    assert (late["total"] - late["actual"]).abs().mean() < (late["naive"] - late["actual"]).abs().mean()
    changed = [dataclasses.replace(x, home_goals=x.home_goals + 9) if x.season > 2014 else x for x in m]
    assert fit_totals(changed, 2010, 2014, SMALL) == fit           # seasons after the fit don't matter
