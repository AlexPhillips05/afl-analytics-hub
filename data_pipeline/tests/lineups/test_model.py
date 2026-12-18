import numpy as np
import pandas as pd
import pytest

from lineups.model import (LineupModel, LineupSettings, TRAIN_FIRST, build_lineup_diff, fit_lineup, fit_plain, folds,
                           load, out_of_fold, save)
from lineups.values import ValueSettings


def synthetic(n_per_season=60, seasons=range(2012, 2022), seed=0):
    rng = np.random.default_rng(seed)
    rows = []
    for s in seasons:
        for _ in range(n_per_season):
            elo, vai, ld = rng.normal(0, 80), rng.normal(20, 20), rng.normal(0, 10)
            rows.append(dict(season=s, home_team="A", away_team="B", elo_diff=elo, vai_diff=vai, lineup_diff=ld,
                             target_home_margin=0.1 * elo + 0.05 * vai + 2.0 * ld + 1.0))
    f = pd.DataFrame(rows)
    f["expected_home_win_prob"] = 1 / (1 + 10 ** (-(f["elo_diff"] + f["vai_diff"]) / 400))
    return f


def test_beta_is_the_lineup_coefficient_in_elo_points():
    f = synthetic()
    fit = fit_lineup(f, f.index)
    assert fit.points_per_unit == pytest.approx(2.0)
    assert fit.beta == pytest.approx(20.0)              # 2 points per unit / 0.1 points per Elo point
    gap = f["elo_diff"] + f["vai_diff"] + 20.0 * f["lineup_diff"]
    assert fit.prob(f) == pytest.approx(1 / (1 + 10 ** (-gap / 400)))
    assert fit.margin(f) == pytest.approx(f["target_home_margin"])


def test_plain_fit_ignores_lineups_and_uses_the_engine_probability():
    f = synthetic()
    plain = fit_plain(f, f.index)
    assert plain.prob(f) == pytest.approx(f["expected_home_win_prob"])


def test_folds_train_from_2013_and_out_of_fold_covers_the_validation_seasons():
    f = synthetic()
    fs = folds(f)
    assert all(f.loc[train, "season"].min() == TRAIN_FIRST for _, train, _ in fs)
    assert [s for s, _, _ in fs] == [2014, 2015, 2016, 2017, 2018, 2019, 2021]
    oof = out_of_fold(f, fs)
    assert set(oof.columns) == {"lineup_margin", "lineup_prob", "elo_margin", "elo_prob"}
    assert len(oof) == 7 * 60


def test_build_lineup_diff_end_to_end_on_a_tiny_world():
    # A loses its star (value 30) in m3; B unchanged.
    rows = []
    for m, date in (("m1", "2013-03-01"), ("m2", "2013-03-08"), ("m3", "2013-03-15")):
        for team in ("A", "B"):
            for p in range(22):
                pid = f"{team}{p}"
                if m == "m3" and pid == "A0":
                    pid = "A99"                       # debutant in for the star
                rows.append(dict(match_id=m, season=2013, date=date, team=team, player_id=pid, position="C",
                                 rating_points=30.0 if pid == "A0" else 10.0))
    games = pd.DataFrame(rows)
    history = pd.DataFrame({"match_id": ["m1", "m2", "m3"], "home_team": ["A"] * 3, "away_team": ["B"] * 3})
    settings = LineupSettings(ValueSettings(half_life=1e9, shrink=0.0), baseline_half_life=1e9)
    diff = build_lineup_diff(games, history, settings, replacement=5.0)
    assert diff.iloc[0] == 0.0
    assert diff.iloc[2] < 0                            # A weaker than the lineups Elo has seen


def test_artifact_round_trip(tmp_path):
    model = LineupModel(settings=LineupSettings(ValueSettings(), 8.0), replacement=5.0, beta=3.0,
                        points_per_unit=0.3, holdout_beta=2.5, adopted=True, trained_seasons=(2013, 2026))
    save(model, tmp_path / "m.joblib")
    assert load(tmp_path / "m.joblib") == model
