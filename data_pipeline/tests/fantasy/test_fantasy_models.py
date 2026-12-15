import numpy as np
import pandas as pd
import pytest

from fantasy.direct import fit_direct
from fantasy.features import DIRECT_COLUMNS, TOG_COLUMNS, rate_columns
from fantasy.rates import fit_rate
from fantasy.tog import fit_tog, residual_keys

RNG = np.random.default_rng(1)
N = 4000


def _zeros(columns):
    return pd.DataFrame(0.0, index=range(N), columns=sorted(set(columns)))


def test_tog_model_follows_recent_tog_and_keeps_residuals():
    rows = _zeros(TOG_COLUMNS)
    rows["tog_ewm"] = RNG.uniform(50, 95, N)
    rows["time_on_ground"] = rows["tog_ewm"] + RNG.normal(0, 3, N)
    model = fit_tog("ridge", rows)
    assert np.mean(np.abs(model.predict(rows) - rows["time_on_ground"])) < 4
    assert set(model.residuals) == {"field|0"}
    assert len(model.residual_pool("bench|2")) > 0          # unknown key falls back to the pooled residuals
    assert residual_keys(rows.assign(is_sub=1.0, era_sub=1.0)).iloc[0] == "sub|1"


@pytest.mark.parametrize("kind", ["glm", "xgboost"])
def test_rate_model_recovers_rates_with_exposure(kind):
    rows = _zeros(rate_columns("kicks"))
    rows["long_kicks"] = RNG.normal(0, 1, N)
    rows["exposure"] = RNG.uniform(40, 100, N)
    true_rate = np.exp(-2.5 + 0.5 * rows["long_kicks"])
    rows["kicks"] = RNG.poisson(true_rate * rows["exposure"])
    rate = fit_rate("kicks", kind, rows).predict_rate(rows)
    assert np.corrcoef(rate, true_rate)[0, 1] > 0.9
    assert rate.mean() == pytest.approx(true_rate.mean(), rel=0.1)


@pytest.mark.parametrize("kind", ["ridge", "xgboost"])
def test_direct_model_learns_from_form(kind):
    rows = _zeros(DIRECT_COLUMNS)
    rows["fp_base"] = RNG.uniform(30, 110, N)
    rows["fantasy_points"] = rows["fp_base"] + RNG.normal(0, 5, N)
    pred = fit_direct(kind, rows).predict(rows)
    assert np.corrcoef(pred, rows["fantasy_points"])[0, 1] > 0.95


def test_with_residuals_replaces_the_pools():
    from fantasy.tog import with_residuals
    rows = _zeros(TOG_COLUMNS)
    rows["tog_ewm"] = RNG.uniform(50, 95, N)
    rows["time_on_ground"] = rows["tog_ewm"] + RNG.normal(0, 3, N)
    model = with_residuals(fit_tog("ridge", rows), np.full(10, 7.0), np.array(["bench|2"] * 10))
    assert set(model.residuals) == {"bench|2"} and (model.residual_pool("bench|2") == 7.0).all()
