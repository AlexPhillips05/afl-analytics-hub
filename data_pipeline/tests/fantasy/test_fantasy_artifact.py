import dataclasses

import numpy as np
import pandas as pd
import pytest

from fantasy.artifact import FantasyModel, load, save
from fantasy.direct import fit_direct
from fantasy.features import FeatureSettings, build_features
from fantasy.rates import fit_rate
from fantasy.scoring import STATS, fantasy_score
from fantasy.simulate import fit_sim_params
from fantasy.tog import fit_tog
from tests.fantasy.helpers import synthetic_games


@pytest.fixture(scope="module")
def fitted():
    f = build_features(synthetic_games(n_rounds=10))
    train = f[f["exposure"].notna() & (f["round_number"] < 10)]
    rates = {s: fit_rate(s, "glm", train) for s in STATS}
    mu = np.column_stack([rates[s].predict_rate(train) for s in STATS]) * train["exposure"].to_numpy()[:, None]
    sim = fit_sim_params(train[list(STATS)].to_numpy(float), mu, train["line"].to_numpy())
    model = FantasyModel(FeatureSettings(), fit_tog("ridge", train), rates, sim, "per_stat",
                         fit_direct("ridge", train), 40.0, (2024, 2025), "test")
    return model, f[f["round_number"] == 10]


def test_predict_columns_and_consistency(fitted):
    model, rows = fitted
    out = model.predict(rows, n_draws=500)
    assert list(out.columns) == ["expected_tog", *STATS, "expected_score", "p10", "p50", "p90"]
    np.testing.assert_allclose(out["expected_score"], fantasy_score(out[list(STATS)]))
    assert (out["p10"] <= out["p50"]).all() and (out["p50"] <= out["p90"]).all()


def test_baseline_mode_scales_counts_to_the_ewma(fitted):
    model, rows = fitted
    base = dataclasses.replace(model, mode="baseline").expected(rows)
    np.testing.assert_allclose(base["expected_score"], rows["fp_base"].fillna(40.0), rtol=1e-6)


def test_save_and_load(tmp_path, fitted):
    model, rows = fitted
    save(model, tmp_path / "m.joblib")
    again = load(tmp_path / "m.joblib")
    pd.testing.assert_frame_equal(again.expected(rows), model.expected(rows))
    with pytest.raises(FileNotFoundError, match="train_fantasy.py"):
        load(tmp_path / "missing.joblib")


def test_direct_mode_scales_counts_to_the_direct_model(fitted):
    model, rows = fitted
    out = dataclasses.replace(model, mode="direct").expected(rows)
    np.testing.assert_allclose(out["expected_score"], np.maximum(model.direct.predict(rows), 0), rtol=1e-6)


def test_predict_uses_the_scaled_rates(fitted):
    model, rows = fitted
    high = rows.assign(fp_base=300.0)
    out = dataclasses.replace(model, mode="baseline").predict(high, n_draws=500)
    np.testing.assert_allclose(out["expected_score"], 300.0, rtol=1e-6)
    assert (np.abs(out["p50"] - 300.0) / 300.0 < 0.15).all()


def test_direct_mode_without_a_direct_model_raises(fitted):
    model, rows = fitted
    bad = dataclasses.replace(model, mode="direct", direct=None)
    with pytest.raises(ValueError, match="direct mode needs a direct model"):
        bad.expected(rows)


def test_non_finite_target_raises(fitted):
    model, rows = fitted
    bad = dataclasses.replace(model, mode="baseline", debut_mean=float("nan"))
    with pytest.raises(ValueError, match="non-finite"):
        bad.expected(rows.assign(fp_base=np.nan))
