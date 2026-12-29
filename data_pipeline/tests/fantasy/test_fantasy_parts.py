import numpy as np
import pandas as pd

from fantasy.direct import fit_direct
from fantasy.features import FeatureSettings, build_features
from fantasy.rates import fit_rate
from fantasy.scoring import STATS
from fantasy.tog import fit_tog
from fantasy.training import fit_components, make_folds, oof_components, trainable
from tests.fantasy.helpers import synthetic_games


def test_models_read_their_own_parts():
    f = build_features(synthetic_games(n_rounds=10))
    rows = f[trainable(f)]
    old, new = fit_rate("hitouts", "glm", rows), fit_rate("hitouts", "glm", rows, ("ruck",))
    assert not np.allclose(old.predict_rate(rows), new.predict_rate(rows))
    assert fit_tog("ridge", rows, parts=("ruck",)).parts == ("ruck",)


def test_files_from_before_the_parts_predict_as_before():
    f = build_features(synthetic_games(n_rounds=10))
    rows = f[trainable(f)]
    model = fit_rate("kicks", "glm", rows)
    before = model.predict_rate(rows)
    del model.__dict__["parts"]                                             # as a file saved without the field
    np.testing.assert_array_equal(model.predict_rate(rows), before)
    settings = FeatureSettings()
    del settings.__dict__["parts"]
    assert settings.parts == ()


def test_parallel_out_of_fold_matches_fitting_one_by_one():
    f = build_features(synthetic_games(seasons=(2022, 2023, 2024, 2025)))
    folds = make_folds(f, (2024, 2025))
    out = oof_components({"tog": "xgboost", "kicks": "glm", "marks": "xgboost"}, f, folds)
    for stat, kind in (("kicks", "glm"), ("marks", "xgboost")):
        one = pd.concat([pd.Series(fit_rate(stat, kind, f.loc[tr]).predict_rate(f.loc[va]), index=va)
                         for _, tr, va in folds])
        pd.testing.assert_series_equal(out[stat], one, rtol=1e-12)
    tog = pd.concat([pd.Series(fit_tog("xgboost", f.loc[tr]).predict(f.loc[va]), index=va) for _, tr, va in folds])
    pd.testing.assert_series_equal(out["tog"], tog, rtol=1e-12)


def test_components_fitted_together_carry_their_parts():
    f = build_features(synthetic_games(seasons=(2022, 2023, 2024, 2025)))
    index = f.index[trainable(f)]
    tog, rates, direct, _, _ = fit_components(f, index, "ridge", {s: "glm" for s in STATS}, "ridge", parts=("ruck",))
    assert all(m.parts == ("ruck",) for m in (tog, direct, *rates.values()))
    rows = f.loc[index]
    for pred in (tog.predict(rows), direct.predict(rows), *(m.predict_rate(rows) for m in rates.values())):
        assert len(pred) == len(rows) and np.isfinite(pred).all()


def test_out_of_fold_passes_the_parts_on():
    f = build_features(synthetic_games(seasons=(2022, 2023, 2024, 2025)))
    folds = make_folds(f, (2024, 2025))
    parts = ("ruck", "clearance")
    kinds = {"direct": "ridge", "hitouts": "glm"}
    out, plain = oof_components(kinds, f, folds, parts), oof_components(kinds, f, folds)
    direct = pd.concat([pd.Series(fit_direct("ridge", f.loc[tr], parts).predict(f.loc[va]), index=va)
                        for _, tr, va in folds])
    hitouts = pd.concat([pd.Series(fit_rate("hitouts", "glm", f.loc[tr], parts).predict_rate(f.loc[va]), index=va)
                         for _, tr, va in folds])
    for name, one in (("direct", direct), ("hitouts", hitouts)):
        pd.testing.assert_series_equal(out[name], one, rtol=1e-12)
        assert not np.allclose(out[name], plain[name])
