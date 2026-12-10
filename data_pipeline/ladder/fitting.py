"""Score ladder projections against how seasons finished, and fit the strength-offset size. Pure: no database.

The score is log loss on each club's finals and top-4 chances (averaged), so a confident miss ("98%" that didn't
happen) costs far more than a modest one. Each checkpoint is simulated once per sigma on a grid; the fit then
interpolates between grid points, so curve fitting needs no further simulation.
"""
import math
from collections.abc import Callable
from dataclasses import dataclass

import numpy as np

from ladder.backtest import Checkpoint
from ladder.calibration import stage_sigma
from ladder.simulate import SEED, Projection, simulate

SIGMA_GRID = tuple(range(0, 201, 10))
SIGMA0_GRID = tuple(range(0, 201, 10))
K_GRID = (0.0, 0.125) + tuple(x / 4 for x in range(1, 13))   # 0 (flat) .. 3.0
CLIP = 0.001


def log_loss(prob: float, happened: bool) -> float:
    p = min(max(prob, CLIP), 1 - CLIP)
    return -math.log(p if happened else 1 - p)


def club_loss(p: Projection, place: int, finals_spots: int) -> float:
    return (log_loss(p.finals, place < finals_spots) + log_loss(p.top4, place < 4)) / 2


def checkpoint_loss(projections: list[Projection], places: dict[str, int], finals_spots: int) -> float:
    """Summed club loss for one projection."""
    return sum(club_loss(p, places[p.team], finals_spots) for p in projections)


@dataclass(frozen=True)
class ScoreRow:
    season: int
    after_round: int | None
    share_remaining: float
    clubs: int
    losses: tuple[float, ...]   # summed club loss at each sigma of the grid used


def score_row(checkpoint: Checkpoint, places: dict[str, int], finals_spots: int, mean_total: float, slope: float,
              sigmas=SIGMA_GRID, simulations: int = 2000, seed: int = SEED) -> ScoreRow:
    """Simulate the checkpoint once per sigma (same seed: common random numbers) and score each projection."""
    losses = tuple(
        checkpoint_loss(simulate(checkpoint.played, checkpoint.remaining, checkpoint.teams, finals_spots, mean_total,
                                 simulations=simulations, seed=seed, sigma=float(s), slope=slope),
                        places, finals_spots)
        for s in sigmas)
    return ScoreRow(checkpoint.season, checkpoint.after_round, checkpoint.share_remaining, len(checkpoint.teams),
                    losses)


def mean_loss(rows: list[ScoreRow], sigma_of: Callable[[float], float], sigmas=SIGMA_GRID) -> float:
    """Mean club loss over `rows` when each checkpoint uses sigma_of(its share remaining), interpolated on the grid."""
    total = sum(float(np.interp(sigma_of(r.share_remaining), sigmas, r.losses)) for r in rows)
    return total / sum(r.clubs for r in rows)


def band_of(f: float, bands: int = 5) -> int:
    """Season-stage band: 0 = earliest (f near 1), bands - 1 = latest."""
    return min(int((1.0 - f) * bands), bands - 1)


@dataclass(frozen=True)
class BandFit:
    band: int
    checkpoints: int
    best_sigma: float
    loss: float
    loss_at_zero: float


def band_optima(rows: list[ScoreRow], sigmas=SIGMA_GRID, bands: int = 5) -> list[BandFit]:
    """The best grid sigma for each season-stage band that has checkpoints (shows the shape a curve must follow)."""
    fits = []
    for band in range(bands):
        members = [r for r in rows if band_of(r.share_remaining, bands) == band]
        if not members:
            continue
        clubs = sum(r.clubs for r in members)
        per_sigma = [sum(r.losses[i] for r in members) / clubs for i in range(len(sigmas))]
        best = int(np.argmin(per_sigma))
        fits.append(BandFit(band, len(members), sigmas[best], per_sigma[best], per_sigma[0]))
    return fits


@dataclass(frozen=True)
class CurveFit:
    sigma0: float
    k: float
    loss: float


def fit_curve(rows: list[ScoreRow], sigmas=SIGMA_GRID, sigma0_grid=SIGMA0_GRID, k_grid=K_GRID) -> CurveFit:
    """Grid search sigma(f) = sigma0 * f ** k on mean loss (first best wins ties)."""
    best = None
    for sigma0 in sigma0_grid:
        for k in k_grid:
            loss = mean_loss(rows, lambda f, s0=sigma0, kk=k: stage_sigma(f, s0, kk), sigmas)
            if best is None or loss < best.loss - 1e-12:
                best = CurveFit(sigma0, k, loss)
    return best


def reliability(pairs: list[tuple[float, bool]], bins: int = 10) -> list[dict]:
    """Projected chance vs observed rate in equal-width bins (a chance of exactly 1.0 goes in the top bin)."""
    table = []
    for b in range(bins):
        members = [(p, hit) for p, hit in pairs if min(int(p * bins), bins - 1) == b]
        if members:
            table.append({"lo": b / bins, "hi": (b + 1) / bins, "count": len(members),
                          "projected": sum(p for p, _ in members) / len(members),
                          "observed": sum(hit for _, hit in members) / len(members)})
    return table


def top_rated(ratings: dict[str, float], n: int = 5) -> list[str]:
    return sorted(ratings, key=lambda t: (-ratings[t], t))[:n]
