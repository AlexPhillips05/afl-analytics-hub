import numpy as np
import pytest

from fantasy_projection.simulate import simulate_season


def test_certain_games_give_exact_averages():
    exp = np.array([[80.0, 100.0, np.nan], [50.0, np.nan, np.nan]])
    out = simulate_season(np.array([300.0, 0.0]), np.array([3, 0]), exp, np.full_like(exp, 1e-6),
                          np.where(np.isnan(exp), 0.0, 1.0), sigma=0.0, n_sims=200)
    np.testing.assert_allclose(out["exp_games"], [2, 1])
    np.testing.assert_allclose(out["rest_avg"], [90, 50])
    np.testing.assert_allclose(out["season_avg"], [96, 50], rtol=1e-6)
    np.testing.assert_allclose(out["total"], [480, 50])


def test_chance_spread_and_reproducibility():
    exp = np.full((2, 20), 80.0)
    args = (np.zeros(2), np.zeros(2), exp, np.full_like(exp, 20.0), np.full_like(exp, 0.5))
    a = simulate_season(*args, sigma=0.1, n_sims=3000, seed=4)
    b = simulate_season(*args, sigma=0.1, n_sims=3000, seed=4)
    np.testing.assert_allclose(a["exp_games"], 10)
    assert (a["avg_p10"] < a["season_avg"]).all() and (a["season_avg"] < a["avg_p90"]).all()
    assert a["season_avg"] == pytest.approx(80, rel=0.02)
    for k in a:
        np.testing.assert_array_equal(a[k], b[k])
