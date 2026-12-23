import numpy as np
import pandas as pd
import pytest

from offdef.blend import BASELINE_COLUMNS, OFFDEF_COLUMNS, fit_blend, shifted_prob


def _frame(n=400, seed=0, od_zero=False):
    rng = np.random.default_rng(seed)
    f = pd.DataFrame({"elo_diff": rng.normal(0, 100, n), "vai_diff": rng.normal(0, 40, n),
                      "lineup_diff": rng.normal(0, 3, n), "od_margin": 0.0 if od_zero else rng.normal(0, 15, n)})
    f["target_home_margin"] = 2 + 0.1 * f.elo_diff + 0.1 * f.vai_diff + 0.6 * f.lineup_diff + 0.5 * f.od_margin
    return f


def test_recovers_beta_and_gamma_on_a_linear_case():
    f = _frame()
    fit = fit_blend(f, f.index, OFFDEF_COLUMNS)
    assert fit.beta == pytest.approx(6.0, rel=1e-6)
    assert fit.gamma == pytest.approx(5.0, rel=1e-6)
    assert fit.margin(f) == pytest.approx(f["target_home_margin"].to_numpy())


def test_zero_od_margin_matches_the_baseline():
    f = _frame(od_zero=True)
    blend, base = fit_blend(f, f.index, OFFDEF_COLUMNS), fit_blend(f, f.index, BASELINE_COLUMNS)
    assert blend.gamma == pytest.approx(0.0, abs=1e-9)
    assert shifted_prob(base, blend, f) == pytest.approx(base.prob(f))
    assert blend.margin(f) == pytest.approx(base.margin(f))


def test_prob_refuses_a_fit_with_od_margin():
    f = _frame()
    with pytest.raises(ValueError, match="shifted_prob"):
        fit_blend(f, f.index, OFFDEF_COLUMNS).prob(f)


def test_shifted_prob_equals_baseline_prob_when_od_margin_is_zero():
    f = _frame(od_zero=True)
    base, blend = fit_blend(f, f.index, BASELINE_COLUMNS), fit_blend(f, f.index, OFFDEF_COLUMNS)
    assert shifted_prob(base, blend, f) == pytest.approx(base.prob(f))


def test_shifted_prob_shifts_the_gap_by_the_margin_change_in_elo_points():
    f = _frame()
    base, blend = fit_blend(f, f.index, BASELINE_COLUMNS), fit_blend(f, f.index, OFFDEF_COLUMNS)
    gap = (f.elo_diff + f.vai_diff + base.beta * f.lineup_diff).to_numpy() \
        + (blend.margin(f) - base.margin(f)) / base.coef("elo_diff")
    assert shifted_prob(base, blend, f) == pytest.approx(1 / (1 + 10 ** (-gap / 400)))


def test_baseline_has_no_gamma_and_fits_only_its_rows():
    f = _frame()
    fit = fit_blend(f, f.index[:200], BASELINE_COLUMNS)
    assert fit.gamma == 0.0
    assert fit.columns == BASELINE_COLUMNS
