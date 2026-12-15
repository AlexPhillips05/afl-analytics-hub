import numpy as np

from fantasy.features import FeatureSettings, build_features
from fantasy.scoring import STATS
from fantasy.training import (choose, fit_components, make_folds, oof_baseline, oof_rate, oof_tog,
                              select_settings, trainable)
from tests.fantasy.helpers import synthetic_games

SEASONS = (2013, 2014, 2015, 2016)


def test_folds_train_only_on_earlier_seasons():
    f = build_features(synthetic_games(seasons=SEASONS))
    folds = make_folds(f, val_seasons=(2015, 2016))
    for season, train, val in folds:
        assert (f.loc[train, "season"] < season).all() and (f.loc[val, "season"] == season).all()
        assert trainable(f).loc[val].all()
    tog = oof_tog("ridge", f, folds)
    assert set(tog.index) == set(np.concatenate([v for _, _, v in folds]))
    assert oof_rate("kicks", "glm", f, folds).gt(0).all()
    assert oof_baseline(f, folds).notna().all()


def test_settings_selection_and_components():
    games = synthetic_games(seasons=SEASONS)
    grid = (FeatureSettings(short_half_life=2.0), FeatureSettings(short_half_life=4.0))
    settings, f, table = select_settings(games, grid, val_seasons=(2016,))
    assert settings in grid and len(table) == 2
    tog, rates, direct, sim, debut = fit_components(f, f.index[trainable(f)], "ridge", {s: "glm" for s in STATS},
                                                    "ridge")
    assert set(rates) == set(STATS) and "all" in sim.sigma and debut > 0


def test_choose_needs_both_gates():
    cv = {"per_stat": 17.0, "direct": 17.1, "baseline": 17.4}
    assert choose(cv, {"per_stat": True, "direct": True}, {"per_stat": 17.2, "direct": 17.1, "baseline": 17.5}) == \
        "per_stat"
    assert choose(cv, {"per_stat": False, "direct": True}, {"per_stat": 17.2, "direct": 17.1, "baseline": 17.5}) == \
        "direct"
    assert choose(cv, {"per_stat": True, "direct": False}, {"per_stat": 17.6, "direct": 17.1, "baseline": 17.5}) == \
        "baseline"


def test_oof_sim_inputs_only_use_earlier_seasons():
    from fantasy.training import oof_sim_inputs
    f = build_features(synthetic_games(seasons=SEASONS))
    index = f.index[trainable(f)]
    counts, mu, lines, resid, keys = oof_sim_inputs(f, index, "ridge", {s: "glm" for s in STATS}, n_seasons=2)
    expected_rows = int((trainable(f) & f["season"].isin([2015, 2016])).sum())
    assert counts.shape == (expected_rows, 9) and mu.shape == counts.shape
    assert len(lines) == len(resid) == len(keys) == expected_rows and (mu > 0).all()


def test_fit_components_uses_out_of_fold_pools_by_default():
    f = build_features(synthetic_games(seasons=SEASONS))
    index = f.index[trainable(f)]
    kinds = {s: "glm" for s in STATS}
    in_sample = fit_components(f, index, "ridge", kinds, "ridge", oof=False)
    out_fold = fit_components(f, index, "ridge", kinds, "ridge")
    assert not np.array_equal(in_sample[0].residual_pool("field|0"), out_fold[0].residual_pool("field|0"))
