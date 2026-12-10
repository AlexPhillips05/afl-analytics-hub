import math

import pytest

from ladder.backtest import Checkpoint
from ladder.calibration import stage_sigma
from ladder.fitting import (ScoreRow, band_of, band_optima, checkpoint_loss, club_loss, fit_curve, log_loss,
                            mean_loss, reliability, score_row, top_rated)
from ladder.simulate import Projection, Remaining, simulate

GRID = (0, 10, 20, 30, 40, 50, 60, 70, 80)


def proj(team, finals, top4):
    return Projection(team, 0.0, 0.0, 0.0, finals, top4, 0.0, (0.0,))


def test_log_loss_and_its_clip():
    assert log_loss(0.8, True) == pytest.approx(-math.log(0.8))
    assert log_loss(0.8, False) == pytest.approx(-math.log(0.2))
    assert log_loss(1.0, False) == pytest.approx(-math.log(0.001))


def test_club_loss_averages_finals_and_top4():
    p = proj("A", 0.9, 0.5)

    assert club_loss(p, place=5, finals_spots=8) == pytest.approx((-math.log(0.9) - math.log(0.5)) / 2)
    assert checkpoint_loss([p, proj("B", 0.9, 0.5)], {"A": 5, "B": 5}, 8) == pytest.approx(2 * club_loss(p, 5, 8))


def row(f, best, season=2010):
    """Synthetic checkpoint whose loss is smallest at sigma = best."""
    return ScoreRow(season, None, f, 1, tuple((s - best) ** 2 / 100 for s in GRID))


def test_mean_loss_interpolates_between_grid_points():
    rows = [row(1.0, 40)]

    assert mean_loss(rows, lambda f: 40.0, GRID) == 0.0
    assert mean_loss(rows, lambda f: 45.0, GRID) == pytest.approx((0.0 + 1.0) / 2)


def test_bands_run_from_pre_season_to_the_end():
    assert band_of(1.0) == 0
    assert band_of(0.75) == 1
    assert band_of(0.0) == 4


def test_band_optima_find_each_bands_best_sigma():
    fits = band_optima([row(1.0, 60), row(0.9, 60), row(0.1, 10)], GRID)

    assert [(b.band, b.best_sigma, b.checkpoints) for b in fits] == [(0, 60, 2), (4, 10, 1)]
    assert fits[0].loss_at_zero == pytest.approx(36.0)


def test_fit_curve_recovers_a_known_shape():
    rows = [row(f, stage_sigma(f, 80.0, 1.0)) for f in (1.0, 0.5, 0.25)]   # bests 80, 40, 20: all on the grid

    fit = fit_curve(rows, GRID, sigma0_grid=(60, 70, 80), k_grid=(0.5, 1.0, 2.0))

    assert (fit.sigma0, fit.k) == (80, 1.0)
    assert fit.loss == pytest.approx(0.0)


def test_score_row_matches_a_direct_simulation():
    teams = ["A", "B", "C", "D"]
    remaining = [Remaining(h, a, 0.6, 5.0) for h in teams for a in teams if h != a]
    cp = Checkpoint(2010, None, [], remaining, teams, {t: 1500.0 for t in teams})
    places = {"A": 0, "B": 1, "C": 2, "D": 3}

    r = score_row(cp, places, 2, 170.0, 0.1, sigmas=(0, 50), simulations=500, seed=3)
    direct = simulate([], remaining, teams, 2, 170.0, simulations=500, seed=3, sigma=50.0, slope=0.1)

    assert (r.season, r.share_remaining, r.clubs, len(r.losses)) == (2010, 1.0, 4, 2)
    assert r.losses[1] == pytest.approx(checkpoint_loss(direct, places, 2))


def test_reliability_bins_projected_chances_against_what_happened():
    table = reliability([(0.05, False), (0.08, True), (0.92, True)], bins=10)

    assert table == [
        {"lo": 0.0, "hi": 0.1, "count": 2, "projected": pytest.approx(0.065), "observed": 0.5},
        {"lo": 0.9, "hi": 1.0, "count": 1, "projected": pytest.approx(0.92), "observed": 1.0},
    ]


def test_top_rated_picks_the_highest_ratings():
    assert top_rated({"A": 1500, "B": 1600, "C": 1550}, n=2) == ["B", "C"]
