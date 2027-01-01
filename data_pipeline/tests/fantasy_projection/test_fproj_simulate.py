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


def test_mean_preserving_shift_keeps_each_chance_on_average():
    from fantasy_projection.simulate import _sigmoid, mean_preserving_shift
    p = np.array([0.0, 0.05, 0.5, 0.92, 1.0])
    b = mean_preserving_shift(p, 1.5)
    assert b[0] == 0 and b[-1] == 0
    u = np.random.default_rng(1).normal(0, 1.5, 400_000)
    inner = p[1:-1]
    mean = _sigmoid(np.log(inner / (1 - inner))[:, None] + b[1:-1, None] + u[None]).mean(axis=1)
    np.testing.assert_allclose(mean, inner, atol=0.003)


def test_availability_offset_widens_games_played_but_keeps_its_mean():
    chance = np.full((1, 20), 0.85)
    args = (np.array([0.0]), np.array([0]), np.full((1, 20), 90.0), np.full((1, 20), 1e-6), chance)
    flat = simulate_season(*args, sigma=0.0, n_sims=4000, seed=3)
    lumpy = simulate_season(*args, sigma=0.0, n_sims=4000, seed=3, tau=1.5)
    assert flat["exp_games"][0] == lumpy["exp_games"][0] == 17.0
    assert abs(lumpy["total"][0] - flat["total"][0]) < 1e-6        # the expected total doesn't depend on tau
    flat_width = flat["total_p90"][0] - flat["total_p10"][0]
    lumpy_width = lumpy["total_p90"][0] - lumpy["total_p10"][0]
    assert lumpy_width > 1.5 * flat_width


def test_chance_of_averaging_100_counts_seasons_of_ten_games():
    exp = np.vstack([np.full(20, 120.0), np.full(20, 80.0), np.full(20, 100.0), np.full(20, 120.0)])
    chance = np.ones_like(exp)
    chance[3, 5:] = 0.0                                                  # never reaches 10 games
    out = simulate_season(np.zeros(4), np.zeros(4), exp, np.full_like(exp, 5.0), chance, sigma=0.0, n_sims=2000)
    assert out["p_avg_100"][0] == 1.0 and out["p_avg_100"][1] == 0.0
    assert out["p_avg_100"][2] == pytest.approx(0.5, abs=0.05)
    assert np.isnan(out["p_avg_100"][3])


def test_season_average_has_no_score_noise():
    """Every game expects 100, so the season average is exactly 100 whatever the draws; the range still has the noise."""
    exp = np.full((3, 20), 100.0)
    out = simulate_season(np.zeros(3), np.zeros(3), exp, np.full_like(exp, 25.0), np.full_like(exp, 0.8), sigma=0.12,
                          n_sims=200, tau=2.5)
    np.testing.assert_allclose(out["season_avg"], 100.0)
    assert (out["avg_p90"] - out["avg_p10"] > 20).all()


def test_season_average_still_weighs_points_so_far_by_games_played():
    exp = np.full((1, 10), 80.0)
    out = simulate_season(np.array([1000.0]), np.array([10]), exp, np.full_like(exp, 25.0), np.ones_like(exp), sigma=0.12)
    np.testing.assert_allclose(out["season_avg"], 90.0)      # 10 games at 100 played, 10 at 80 to come


def test_keeping_draws_changes_nothing_else():
    exp = np.array([[90.0, 90.0], [60.0, np.nan], [70.0, 70.0]])
    args = (np.zeros(3), np.zeros(3), exp, np.full_like(exp, 20.0), np.array([[0.9, 0.8], [0.5, 0.0], [1.0, 0.0]]), 0.1)
    plain, kept = simulate_season(*args, n_sims=400, tau=2.0), simulate_season(*args, n_sims=400, tau=2.0, keep=50)
    for key, values in plain.items():
        np.testing.assert_array_equal(values, kept[key])
    assert kept["plays"].shape == kept["scores"].shape == (50, 3, 2)
    assert not kept["plays"][:, 1, 1].any() and kept["plays"][:, 2, 0].all()
