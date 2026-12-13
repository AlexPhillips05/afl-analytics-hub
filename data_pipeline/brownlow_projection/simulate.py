"""Simulating a season's Brownlow count from per-game Plackett–Luce scores. Pure.

A Plackett–Luce draw of a game's 3, 2 and 1 is exactly "add Gumbel(0, 1) noise to every score and take the three
largest" (the Gumbel-max trick, applied three times without replacement)."""
from dataclasses import dataclass

import numpy as np
import pandas as pd

VOTES = np.array([3, 2, 1])
LOW_Q, HIGH_Q = 10, 90
BATCH = 250             # simulations per vectorised batch (memory ~ BATCH x games x slots)
TOP_N = 50              # stored rows: contenders (p_win > 0) plus this many by expected total (the page shows 50)


@dataclass(frozen=True)
class GameSlots:
    """One game's candidates: index into the season's player list, score, and chance of playing (1 if known)."""
    players: np.ndarray
    scores: np.ndarray
    chances: np.ndarray


def _pad(games: list[GameSlots]) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """(games, slots) player index (-1 for padding), score (-inf) and chance of playing (0)."""
    width = max(3, max(len(g.players) for g in games))
    idx = np.full((len(games), width), -1)
    scores = np.full((len(games), width), -np.inf)
    chances = np.zeros((len(games), width))
    for i, g in enumerate(games):
        n = len(g.players)
        idx[i, :n], scores[i, :n], chances[i, :n] = g.players, g.scores, g.chances
    return idx, scores, chances


def draw_votes(scores: np.ndarray, chances: np.ndarray, rng: np.random.Generator,
               sims: int, offsets: np.ndarray | None = None) -> tuple[np.ndarray, np.ndarray]:
    """For (games, slots) scores and chances: (sims, games, 3) slot of each game's 3-, 2- and 1-vote player, and
    whether each pick is real (False when fewer than three players took the field). `offsets` (sims, games, slots),
    if given, is added to the scores first (absent players stay -inf)."""
    games, width = scores.shape
    present = rng.random((sims, games, width)) < chances
    shifted = scores if offsets is None else scores + offsets
    keyed = np.where(present, shifted + rng.gumbel(size=(sims, games, width)), -np.inf)
    top = np.argpartition(-keyed, 2, axis=2)[..., :3]
    values = np.take_along_axis(keyed, top, axis=2)
    order = np.argsort(-values, axis=2, kind="stable")
    return np.take_along_axis(top, order, axis=2), np.isfinite(np.take_along_axis(values, order, axis=2))


def simulate_totals(games: list[GameSlots], n_players: int, sims: int, rng: np.random.Generator,
                    batch: int = BATCH, sigma: float = 0.0) -> np.ndarray:
    """(sims, n_players) simulated season totals over `games`. With sigma > 0 each player gets one random strength
    offset (normal, SD sigma, in score units) per simulated season, shared by all of his games. A game with stored
    estimates comes with its scores pre-adjusted (debias.py) so that under the offset each player's expected votes
    still equal his estimate."""
    totals = np.zeros((sims, n_players))
    if not games:
        return totals
    idx, scores, chances = _pad(games)
    rows = np.arange(len(games))[None, :, None]
    for start in range(0, sims, batch):
        b = min(batch, sims - start)
        offsets = None
        if sigma > 0:
            delta = rng.normal(0.0, sigma, (b, n_players))
            offsets = np.where(idx >= 0, delta[:, idx], 0.0)
        slots, real = draw_votes(scores, chances, rng, b, offsets)
        player = idx[rows, slots]
        keep = real & (player >= 0)
        flat = (np.arange(b)[:, None, None] * n_players + player)[keep]
        points = np.broadcast_to(VOTES, keep.shape)[keep]
        totals[start:start + b] = np.bincount(flat, weights=points, minlength=b * n_players).reshape(b, n_players)
    return totals


def summarise(totals: np.ndarray, ineligible: np.ndarray) -> dict[str, np.ndarray]:
    """Per player: mean total, 10th/90th percentiles, chance of winning (shared wins count for each player; NaN when
    ineligible) and chance of finishing top 3 among all players (ties at third count)."""
    low, high = np.percentile(totals, [LOW_Q, HIGH_Q], axis=0)
    eligible = np.where(ineligible[None, :], -np.inf, totals)
    best = eligible.max(axis=1, keepdims=True)
    p_win = np.where(ineligible, np.nan, (eligible == best).mean(axis=0))
    k = min(3, totals.shape[1])
    third = np.partition(totals, -k, axis=1)[:, -k][:, None]
    return {"expected_total": totals.mean(axis=0), "low": low, "high": high, "p_win": p_win,
            "p_top3": (totals >= third).mean(axis=0)}


def keep_rows(table: pd.DataFrame, top_n: int = TOP_N) -> pd.DataFrame:
    """Players with a chance of winning, plus the top `top_n` by expected total."""
    top = table["expected_total"].rank(ascending=False, method="first") <= top_n
    return table[(table["p_win"] > 0) | top]
