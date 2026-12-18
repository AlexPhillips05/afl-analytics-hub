import numpy as np
import pandas as pd
import pytest

from lineups.elo_model import (BETAS, EloLineupModel, choose_beta, fit_margin, load, margin_frame,
                               phase2_out_of_fold, save)
from lineups.model import LineupSettings
from lineups.values import ValueSettings


def history(seasons=range(2012, 2022), n=40, shift=0.0, seed=0, noise=0.0):
    rng = np.random.default_rng(seed)
    rows = []
    for s in seasons:
        for _ in range(n):
            gap = rng.normal(0, 80)
            p = 1 / (1 + 10 ** (-(gap + shift) / 400))
            margin = 0.1 * (gap + shift) + rng.normal(0, noise)
            rows.append(dict(season=s, home_team="A", away_team="B", home_rating_pre=1500 + gap, away_rating_pre=1500.0,
                             home_vai=0.0, away_vai=0.0, lineup_shift=shift, expected_home_win_prob=p,
                             home_score=100 + margin, away_score=100.0))
    return pd.DataFrame(rows)


def test_choose_beta_picks_the_best_bits_and_breaks_ties_low():
    good, bad = history(seed=1), history(seed=1)
    bad["expected_home_win_prob"] = 0.5
    assert choose_beta({0.0: bad, 4.0: good}, 2013, 2021) == 4.0
    assert choose_beta({0.0: good, 4.0: good.copy()}, 2013, 2021) == 0.0


def test_margin_frame_shifts_the_gap_and_fit_margin_recovers_the_line():
    h = history(shift=20.0)
    f = margin_frame(h)
    assert f["elo_diff"].iloc[0] == pytest.approx(h["home_rating_pre"].iloc[0] - 1500 + 20.0)
    fit = fit_margin(f, f.index)
    assert fit.coef_[0] == pytest.approx(0.1)


def test_phase2_out_of_fold_chooses_beta_on_earlier_seasons_only():
    hs = {0.0: history(seed=2), 4.0: history(seed=2)}
    hs[0.0].loc[hs[0.0]["season"] < 2016, "expected_home_win_prob"] = 0.5   # beta 0 bad early, equal later
    oof = phase2_out_of_fold(hs)
    assert set(oof.columns) == {"margin", "prob", "beta"}
    assert oof.loc[hs[0.0]["season"].loc[oof.index] == 2014, "beta"].unique().tolist() == [4.0]
    assert len(oof) == 7 * 40
    assert BETAS[0] == 0.0


def test_artifact_round_trip(tmp_path):
    from sklearn.linear_model import LinearRegression
    lr = LinearRegression().fit([[0.0, 0.0], [1.0, 0.0], [0.0, 1.0]], [0.0, 1.0, 2.0])
    model = EloLineupModel(beta=4.0, margin=lr, holdout_beta=3.0, holdout_margin=lr, adopted=True,
                           settings=LineupSettings(ValueSettings(), 8.0), replacement=4.7,
                           trained_seasons=(2013, 2026))
    save(model, tmp_path / "e.joblib")
    loaded = load(tmp_path / "e.joblib")
    assert (loaded.beta, loaded.holdout_beta, loaded.adopted) == (4.0, 3.0, True)
