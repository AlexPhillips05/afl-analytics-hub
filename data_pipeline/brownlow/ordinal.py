"""Baseline: proportional-odds (ordinal logistic) model of each player's votes (0 < 1 < 2 < 3), fitted per player
row, then rescaled within each game so P(3), P(2) and P(1) each sum to 1 across the game's players."""
from dataclasses import dataclass, field

import numpy as np
from scipy.optimize import minimize
from scipy.special import expit

from brownlow.scaling import Standardiser, chosen_rows, game_starts


def _cuts(theta: np.ndarray) -> np.ndarray:
    """Unconstrained (t0, u1, u2) -> increasing cut points c0 < c1 < c2."""
    t0, u1, u2 = theta
    c1 = t0 + np.exp(u1)
    return np.array([t0, c1, c1 + np.exp(u2)])


def _nll(params: np.ndarray, X: np.ndarray, y: np.ndarray, alpha: float):
    d = X.shape[1]
    w, theta = params[:d], params[d:]
    c = _cuts(theta)
    padded = np.concatenate(([-np.inf], c, [np.inf]))
    s = X @ w
    a, b = padded[y + 1] - s, padded[y] - s        # P(y) = F(a) - F(b)
    Fa, Fb = expit(a), expit(b)
    p = np.maximum(Fa - Fb, 1e-300)
    fa, fb = Fa * (1 - Fa), Fb * (1 - Fb)
    n = len(y)
    value = -np.log(p).sum() / n + 0.5 * alpha * w @ w
    grad_w = (((fa - fb) / p) @ X) / n + alpha * w   # d(-ll)/ds = (f(a) - f(b)) / P; ds/dw = x
    grad_c = np.zeros(3)
    for k in range(3):
        grad_c[k] = (-(fa / p)[y == k].sum() + (fb / p)[y == k + 1].sum()) / n
    t0, u1, u2 = theta
    grad_theta = np.array([grad_c.sum(), np.exp(u1) * (grad_c[1] + grad_c[2]), np.exp(u2) * grad_c[2]])
    return value, np.concatenate([grad_w, grad_theta])


def rescale_within_games(raw: np.ndarray, starts: np.ndarray) -> np.ndarray:
    """(rows, 3) per-player P(3), P(2), P(1) -> each column divided by its game total."""
    counts = np.diff(np.append(starts, len(raw)))
    totals = np.add.reduceat(raw, starts, axis=0)
    return raw / np.repeat(totals, counts, axis=0)


@dataclass
class OrdinalLogit:
    alpha: float = 0.001
    coef_: np.ndarray | None = None
    cuts_: np.ndarray | None = None
    scaler: Standardiser = field(default_factory=Standardiser)

    def fit(self, X: np.ndarray, game: np.ndarray, votes: np.ndarray) -> "OrdinalLogit":
        X = np.asarray(X, dtype=float)
        y = np.asarray(votes, dtype=int)
        Xs = self.scaler.fit(X).transform(X)
        start = np.concatenate([np.zeros(Xs.shape[1]), [2.0, 0.0, 0.0]])
        result = minimize(_nll, start, args=(Xs, y, self.alpha), jac=True, method="L-BFGS-B")
        if not result.success:
            raise RuntimeError(f"Ordinal fit did not converge: {result.message}")
        self.coef_ = result.x[:Xs.shape[1]]
        self.cuts_ = _cuts(result.x[Xs.shape[1]:])
        return self

    def player_probabilities(self, X: np.ndarray) -> np.ndarray:
        """(rows, 3): each player's own P(3), P(2), P(1) before rescaling within the game."""
        s = self.scaler.transform(np.asarray(X, dtype=float)) @ self.coef_
        F = expit(self.cuts_[None, :] - s[:, None])     # P(y <= 0), P(y <= 1), P(y <= 2)
        return np.column_stack([1 - F[:, 2], F[:, 2] - F[:, 1], F[:, 1] - F[:, 0]])

    def predict(self, X: np.ndarray, game: np.ndarray) -> np.ndarray:
        return rescale_within_games(self.player_probabilities(X), game_starts(game))

    def log_prob_by_game(self, X: np.ndarray, game: np.ndarray, votes: np.ndarray) -> np.ndarray:
        """Log-probability of each game's actual 3-2-1: P3[c3] * P2[c2] * P1[c1] over its total across all ordered
        triples of distinct players (inclusion-exclusion; each column sums to 1), so it's a proper distribution."""
        starts = game_starts(game)
        chosen = chosen_rows(votes, starts)
        p = self.predict(X, game)
        p3, p2, p1 = p[:, 0], p[:, 1], p[:, 2]
        overlap = (np.add.reduceat(p3 * p2, starts) + np.add.reduceat(p3 * p1, starts)
                   + np.add.reduceat(p2 * p1, starts))
        norm = 1 - overlap + 2 * np.add.reduceat(p3 * p2 * p1, starts)
        return np.log(p3[chosen[:, 0]]) + np.log(p2[chosen[:, 1]]) + np.log(p1[chosen[:, 2]]) - np.log(norm)
