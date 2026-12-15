import numpy as np

from fantasy.scoring import fantasy_score
from fantasy.simulate import SimParams, draw_scores, fit_sim_params, simulate_summary

RATES = np.array([[0.20, 0.15, 0.08, 0.05, 0.015, 0.012, 0.0, 0.012, 0.010],
                  [0.10, 0.05, 0.06, 0.03, 0.010, 0.010, 0.4, 0.008, 0.008]])
TOG = np.array([85.0, 80.0])
QUARTER = np.ones(2)


def _params(sigma=1e-6):
    return SimParams({"all": np.full(9, sigma)}, {"all": np.eye(9)})


def test_mean_of_draws_matches_expected_score_without_extra_spread():
    draws = draw_scores(TOG, QUARTER, RATES, [np.zeros(1)] * 2, np.full(9, 1e-6), np.eye(9), 20000, seed=3)
    expected = fantasy_score(RATES * TOG[:, None])
    np.testing.assert_allclose(draws.mean(axis=1), expected, rtol=0.01)


def test_summary_percentiles_are_ordered_and_reproducible():
    pools = [np.array([-10.0, 0.0, 5.0])] * 2
    lines = np.array(["mid", "ruck"])
    a = simulate_summary(TOG, QUARTER, RATES, pools, lines, _params(0.3), n_draws=3000, seed=7)
    b = simulate_summary(TOG, QUARTER, RATES, pools, lines, _params(0.3), n_draws=3000, seed=7)
    assert (a["p10"] <= a["p50"]).all() and (a["p50"] <= a["p90"]).all()
    for key in a:
        np.testing.assert_array_equal(a[key], b[key])


def test_fit_recovers_lognormal_spread():
    rng = np.random.default_rng(0)
    n, sigma = 40000, 0.3
    mu = np.full((n, 9), 5.0)
    g = np.exp(sigma * rng.standard_normal((n, 9)) - sigma ** 2 / 2)
    counts = rng.poisson(mu * g)
    params = fit_sim_params(counts, mu, np.array(["mid"] * n))
    s, c = params.for_line("mid")
    np.testing.assert_allclose(s, sigma, atol=0.05)
    assert np.abs(c - np.eye(9)).max() < 0.05
    assert params.for_line("ruck")[0] is params.sigma["all"]


def test_fit_recovers_latent_correlation_despite_poisson_noise():
    rng = np.random.default_rng(1)
    n, sigma = 40000, 0.3
    mu = np.full((n, 9), 5.0)
    r = np.eye(9)
    r[0, 1] = r[1, 0] = 0.6
    z = rng.standard_normal((n, 9)) @ np.linalg.cholesky(r).T
    counts = rng.poisson(mu * np.exp(sigma * z - sigma ** 2 / 2))
    params = fit_sim_params(counts, mu, np.array(["mid"] * n))
    s, c = params.for_line("mid")
    np.testing.assert_allclose(s, sigma, atol=0.05)
    assert abs(c[0, 1] - 0.6) < 0.1
    assert abs(c[0, 2]) < 0.1
