"""Simulate the rest of a season from stored predictions, allowing for the model having misjudged each club.

Each remaining game's winner comes from its stored win probability (the tip's source); its margin from a normal
around the predicted margin, truncated to the winner's side; its total from a normal around the last season's average,
so percentage behaves. All runs are simulated at once per game (numpy), with a fixed seed: identical inputs give
identical projections. Pure: no database.

Strength offsets: in each run every club draws one offset ~ Normal(0, sigma) Elo points (sigma from
ladder/calibration.py), added to all its remaining games: each game's win probability moves on the Elo logistic
scale and its mean margin by `slope` points per Elo point. Offsets come from their own random stream, so sigma = 0
reproduces the fixed-strength projection exactly.

`simulate_season` also plays each run's finals (ladder/finals.py) from its simulated ladder and the same offsets, on a
third random stream, so the ladder projection is the same with or without them.
"""
from dataclasses import dataclass

import numpy as np
from scipy.special import ndtr, ndtri

from ladder.finals import FinalsChance, FinalsInputs, play_finals
from ladder.standings import DRAW_POINTS, WIN_POINTS, Game, standings

SIMULATIONS = 10_000
SEED = 2027
MARGIN_SD = 32.0   # the model's MAE is ~26 points; for a normal, MAE = sd x 0.80
TOTAL_SD = 25.0


@dataclass(frozen=True)
class Remaining:
    home: str
    away: str
    home_win_prob: float
    pred_home_margin: float


@dataclass(frozen=True)
class Projection:
    team: str
    expected_wins: float
    expected_points: float
    expected_percentage: float
    finals: float
    top4: float
    first: float
    positions: tuple[float, ...]   # share of runs finishing in each place, 1st first


def sample_margins(home_wins: np.ndarray, mean_margin: float | np.ndarray, rng: np.random.Generator,
                   sd: float = MARGIN_SD) -> np.ndarray:
    """Home margins from normal(mean_margin, sd), truncated to the winner's side (inverse-CDF sampling), at least 1."""
    p_away_side = ndtr((0.0 - mean_margin) / sd)            # P(margin < 0) under the untruncated normal
    u = rng.random(home_wins.shape)
    u = np.where(home_wins, p_away_side + u * (1.0 - p_away_side), u * p_away_side)
    u = np.clip(u, 1e-12, 1 - 1e-12)
    margins = mean_margin + sd * ndtri(u)
    magnitude = np.maximum(np.abs(np.rint(margins)), 1.0)
    return np.where(home_wins, magnitude, -magnitude)


def shift_probability(p: float | np.ndarray, offset: float | np.ndarray) -> np.ndarray:
    """Home win probability after adding `offset` Elo points to the home side (inverse of the Elo logistic)."""
    p = np.clip(p, 1e-6, 1 - 1e-6)
    gap = 400.0 * np.log10(p / (1.0 - p))
    return 1.0 / (1.0 + 10.0 ** (-(gap + offset) / 400.0))


def simulate(played: list[Game], remaining: list[Remaining], teams: list[str], finals_spots: int,
             mean_total: float, simulations: int = SIMULATIONS, seed: int = SEED,
             sigma: float = 0.0, slope: float = 0.0) -> list[Projection]:
    """Projection for each club in `teams` (same order) after playing out `remaining` `simulations` times.

    `sigma`: size of each club's per-run strength offset (Elo points); `slope`: margin points per Elo point.
    """
    return _home_and_away(played, remaining, teams, finals_spots, mean_total, simulations, seed, sigma, slope)[0]


def simulate_season(played: list[Game], remaining: list[Remaining], teams: list[str], finals_spots: int,
                    mean_total: float, finals: FinalsInputs, simulations: int = SIMULATIONS, seed: int = SEED,
                    sigma: float = 0.0, slope: float = 0.0) -> tuple[list[Projection], list[FinalsChance]]:
    """`simulate`'s projections, and each club's chances through the finals of the same runs."""
    projections, order, offsets = _home_and_away(played, remaining, teams, finals_spots, mean_total, simulations,
                                                 seed, sigma, slope)
    return projections, play_finals(order, offsets, teams, finals_spots, finals, np.random.default_rng([seed, 2]))


def _home_and_away(played, remaining, teams, finals_spots, mean_total, simulations, seed, sigma, slope):
    """(projections, order[run, place] = club index, offsets[run, club])."""
    rng = np.random.default_rng(seed)
    offsets = sigma * np.random.default_rng([seed, 1]).standard_normal((simulations, len(teams)))
    index = {t: i for i, t in enumerate(teams)}
    n = len(teams)

    actual = {s.team: s for s in standings(played, teams)}
    wins = np.tile(np.array([actual[t].wins for t in teams], dtype=float), (simulations, 1))
    draws = np.array([actual[t].draws for t in teams], dtype=float)
    points_for = np.tile(np.array([actual[t].points_for for t in teams], dtype=float), (simulations, 1))
    points_against = np.tile(np.array([actual[t].points_against for t in teams], dtype=float), (simulations, 1))

    for game in remaining:
        h, a = index[game.home], index[game.away]
        if sigma > 0:
            shift = offsets[:, h] - offsets[:, a]
            win_prob = shift_probability(game.home_win_prob, shift)
            mean_margin = game.pred_home_margin + slope * shift
        else:   # exactly today's draws: no round trip through the logit
            win_prob, mean_margin = game.home_win_prob, game.pred_home_margin
        home_wins = rng.random(simulations) < win_prob
        margin = sample_margins(home_wins, mean_margin, rng)
        total = np.maximum(rng.normal(mean_total, TOTAL_SD, simulations), np.abs(margin) + 2)
        home_score, away_score = (total + margin) / 2, (total - margin) / 2
        wins[:, h] += home_wins
        wins[:, a] += ~home_wins
        points_for[:, h] += home_score
        points_against[:, h] += away_score
        points_for[:, a] += away_score
        points_against[:, a] += home_score

    points = WIN_POINTS * wins + DRAW_POINTS * draws
    with np.errstate(divide="ignore", invalid="ignore"):
        percentage = np.where(points_against > 0, points_for / np.where(points_against > 0, points_against, 1) * 100,
                              np.where(points_for > 0, np.inf, 0.0))
    name_order = np.broadcast_to(np.arange(n), (simulations, n))   # teams are in name order: the last tie-break
    order = np.lexsort((name_order, -points_for, -percentage, -points), axis=-1)   # order[s, place] = club
    place = np.empty_like(order)
    np.put_along_axis(place, order, np.broadcast_to(np.arange(n), (simulations, n)), axis=-1)

    projections = []
    for t, team in enumerate(teams):
        shares = np.bincount(place[:, t], minlength=n) / simulations
        finite = percentage[:, t][np.isfinite(percentage[:, t])]
        projections.append(Projection(
            team=team,
            expected_wins=float(wins[:, t].mean()),
            expected_points=float(points[:, t].mean()),
            expected_percentage=float(finite.mean()) if finite.size else 0.0,
            finals=float((place[:, t] < finals_spots).mean()),
            top4=float((place[:, t] < 4).mean()),
            first=float((place[:, t] == 0).mean()),
            positions=tuple(float(s) for s in shares),
        ))
    return projections, order, offsets
