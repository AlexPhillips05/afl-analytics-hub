"""Shared helpers for the Brownlow vote models: game grouping and feature standardisation."""
from dataclasses import dataclass

import numpy as np

VOTE_LEVELS = (3, 2, 1)


def game_starts(game: np.ndarray) -> np.ndarray:
    """Start index of each game's block of rows. Rows must be grouped by game (each game's rows contiguous)."""
    game = np.asarray(game)
    if len(game) == 0:
        raise ValueError("No rows")
    change = np.flatnonzero(game[1:] != game[:-1]) + 1
    starts = np.concatenate(([0], change))
    if len(np.unique(game)) != len(starts):
        raise ValueError("Rows must be grouped by game: a game's rows are not contiguous")
    return starts


def chosen_rows(votes: np.ndarray, starts: np.ndarray) -> np.ndarray:
    """(games, 3) row indices of each game's 3-, 2- and 1-vote players. Raises unless each game has exactly one each."""
    votes = np.asarray(votes)
    ends = np.append(starts[1:], len(votes))
    out = np.empty((len(starts), 3), dtype=int)
    for g, (a, b) in enumerate(zip(starts, ends)):
        block = votes[a:b]
        for j, level in enumerate(VOTE_LEVELS):
            hits = np.flatnonzero(block == level)
            if len(hits) != 1:
                raise ValueError(f"Game starting at row {a} has {len(hits)} players with {level} votes "
                                 "(need exactly 1)")
            out[g, j] = a + hits[0]
    return out


@dataclass
class Standardiser:
    """Centre and scale each feature column on the training rows (a constant column is left unscaled)."""
    mean: np.ndarray | None = None
    scale: np.ndarray | None = None

    def fit(self, X: np.ndarray) -> "Standardiser":
        self.mean = X.mean(axis=0)
        std = X.std(axis=0)
        self.scale = np.where(std > 0, std, 1.0)
        return self

    def transform(self, X: np.ndarray) -> np.ndarray:
        return (X - self.mean) / self.scale
