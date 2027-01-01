from datetime import date, timedelta

import numpy as np
import pandas as pd
import pytest

import train_tip_experiments as script
from elo.models import MatchResult
from lineups.model import LineupModel, LineupSettings
from lineups.values import ValueSettings
from tip_experiments.gate import LIVE_KEY

HOME = {"Carlton": "M.C.G.", "West Coast": "Subiaco", "Sydney": "S.C.G.", "Brisbane Lions": "Gabba"}


@pytest.fixture(scope="module")
def league():
    rng = np.random.default_rng(3)
    matches, games = [], []
    clubs = list(HOME)
    for season in range(2000, 2024):
        for r in range(12):
            order = list(rng.permutation(clubs))
            for home, away in (order[:2], order[2:]):
                mid = f"{season}-{r}-{home}"
                day = date(season, 3, 20) + timedelta(days=int(6 * r))
                hg, ag = (int(x) for x in rng.integers(6, 18, 2))
                matches.append(MatchResult(season=season, round_number=r, is_final=r == 11, home_team=home, away_team=away,
                                           home_goals=hg, home_behinds=9, away_goals=ag, away_behinds=9, match_id=mid,
                                           date=day, venue=HOME[home]))
                if season >= 2012:
                    games += [{"match_id": mid, "season": season, "date": day, "team": t, "player_id": f"{t}{i}",
                               "position": "C", "rating_points": float(rng.normal(10, 3))}
                              for t in (home, away) for i in range(3)]
    return matches, pd.DataFrame(games)


LINEUP = LineupModel(settings=LineupSettings(ValueSettings(), 8.0), replacement=5.0, beta=5.0, points_per_unit=0.6,
                     holdout_beta=5.0, adopted=True, trained_seasons=(2013, 2023))


def test_the_whole_run_works_and_noise_does_not_reach_the_holdout(league):
    saved = []
    report, model = script.evaluate(*league, LINEUP, saved.append)
    assert len(saved) == 1 and "holdout" not in saved[0]       # saved before the holdout
    assert set(report["effects"]) == {"long_short", "long_after_away", "home_after_long", "final_vai"}
    assert report["passed"] == [] and report["holdout"] is None and model is None
    assert report["holdout_looks"] == 2


def test_the_holdout_path_works_when_everything_passes(league, monkeypatch):
    monkeypatch.setattr(script, "compare", lambda *a: {**script.gate_compare(*a), "usual_bar": True, "not_worse": True,
                                                       "better": True})
    monkeypatch.setattr(script, "effect_passes", lambda *a: True)
    monkeypatch.setattr(script, "LIST_GRID", [(0.0, 0.8), (4.0, 0.7)])
    monkeypatch.setattr(script, "FINALS_GRID", [34.0, 50.0])
    report, model = script.evaluate(*league, LINEUP, lambda cv: None)
    assert len(report["passed"]) == 6 and report["holdout_looks"] == 3
    assert report["adopted"] and model.adopted
    assert set(model.effects) == set(script.TERMS)


def test_live_key_is_in_both_grids():
    assert LIVE_KEY[:2] in script.LIST_GRID and LIVE_KEY[2] in script.FINALS_GRID


def test_refuses_to_run_twice(tmp_path, monkeypatch, capsys):
    report = tmp_path / "tip_experiments.json"
    report.write_text("{}")
    monkeypatch.setattr(script, "REPORT_PATH", report)
    assert script.main() == 1
    assert "already" in capsys.readouterr().err
