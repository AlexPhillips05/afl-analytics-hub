"""Plackett–Luce model of Brownlow votes: within a game, the 3-vote goes to player i with probability
exp(s_i) / sum exp(s_j); the 2-vote is drawn the same way from the players left, then the 1-vote. s = x . w."""
from dataclasses import dataclass, field

import numpy as np
from scipy.optimize import minimize

from brownlow.scaling import Standardiser, chosen_rows, game_starts


def _game_max(s: np.ndarray, starts: np.ndarray) -> np.ndarray:
    return np.maximum.reduceat(s, starts)


def _stage_terms(s: np.ndarray, X: np.ndarray, starts: np.ndarray, chosen: np.ndarray):
    """Per-game log-likelihood (games,) and its gradient wrt w summed over games (d,)."""
    counts = np.diff(np.append(starts, len(s)))
    m = np.repeat(_game_max(s, starts), counts)
    e = np.exp(s - m)
    z = np.add.reduceat(e, starts)                         # (G,)
    ex = np.add.reduceat(e[:, None] * X, starts, axis=0)   # (G, d)
    m_g = _game_max(s, starts)
    tiny = np.finfo(float).tiny
    ll = np.zeros(len(starts))
    grad = np.zeros(X.shape[1])
    for k in range(3):
        c = chosen[:, k]
        ll += s[c] - m_g - np.log(np.maximum(z, tiny))
        grad += (X[c] - ex / np.maximum(z, tiny)[:, None]).sum(axis=0)
        z = z - e[c]
        ex = ex - e[c][:, None] * X[c]
    return ll, grad


@dataclass
class PlackettLuce:
    alpha: float = 0.001                 # L2 penalty on the standardised weights
    coef_: np.ndarray | None = None
    scaler: Standardiser = field(default_factory=Standardiser)

    def _objective(self, w, X, starts, chosen):
        ll, grad = _stage_terms(X @ w, X, starts, chosen)
        n = len(starts)
        return -ll.sum() / n + 0.5 * self.alpha * w @ w, -grad / n + self.alpha * w

    def fit(self, X: np.ndarray, game: np.ndarray, votes: np.ndarray) -> "PlackettLuce":
        starts = game_starts(game)
        chosen = chosen_rows(votes, starts)
        Xs = self.scaler.fit(np.asarray(X, dtype=float)).transform(np.asarray(X, dtype=float))
        result = minimize(self._objective, np.zeros(Xs.shape[1]), args=(Xs, starts, chosen), jac=True,
                          method="L-BFGS-B")
        if not result.success:
            raise RuntimeError(f"Plackett–Luce fit did not converge: {result.message}")
        self.coef_ = result.x
        return self

    def scores(self, X: np.ndarray) -> np.ndarray:
        return self.scaler.transform(np.asarray(X, dtype=float)) @ self.coef_

    def log_prob_by_game(self, X: np.ndarray, game: np.ndarray, votes: np.ndarray) -> np.ndarray:
        """Log-probability of each game's actual 3-2-1 sequence, (games,) in row order."""
        starts = game_starts(game)
        Xs = self.scaler.transform(np.asarray(X, dtype=float))
        ll, _ = _stage_terms(Xs @ self.coef_, Xs, starts, chosen_rows(votes, starts))
        return ll

    def predict(self, X: np.ndarray, game: np.ndarray) -> np.ndarray:
        """(rows, 3): each player's exact P(3 votes), P(2), P(1). Each column sums to 1 within a game."""
        return vote_probabilities(self.scores(X), game_starts(game))


def vote_probabilities(s: np.ndarray, starts: np.ndarray) -> np.ndarray:
    """Exact Plackett–Luce marginals for the first three picks of each game. O(n^2) per game."""
    out = np.empty((len(s), 3))
    ends = np.append(starts[1:], len(s))
    tiny = np.finfo(float).tiny
    for a, b in zip(starts, ends):
        e = np.exp(s[a:b] - s[a:b].max())
        z = e.sum()
        p3 = e / z
        # z - e loses precision only if one player holds nearly all the weight; not seen at fitted scales.
        rest1 = np.maximum(z - e, tiny)                    # weight left after j takes the 3-vote
        A = p3[:, None] * e[None, :] / rest1[:, None]     # A[j, k] = P(3 to j, 2 to k)
        np.fill_diagonal(A, 0.0)
        p2 = A.sum(axis=0)
        D = np.maximum(z - e[:, None] - e[None, :], tiny)  # weight left after j and k
        B = A / D
        np.fill_diagonal(B, 0.0)
        p1 = e * (B.sum() - B.sum(axis=1) - B.sum(axis=0))
        out[a:b] = np.column_stack([p3, p2, p1])
    return out


def sequence_log_probs(s: np.ndarray, starts: np.ndarray, chosen: np.ndarray) -> np.ndarray:
    """Log-probability of each game's chosen 3-2-1 sequence under scores `s`, (games,) in row order."""
    counts = np.diff(np.append(starts, len(s)))
    m_g = _game_max(s, starts)
    e = np.exp(s - np.repeat(m_g, counts))
    z = np.add.reduceat(e, starts)
    tiny = np.finfo(float).tiny
    ll = np.zeros(len(starts))
    for k in range(3):
        c = chosen[:, k]
        ll += s[c] - m_g - np.log(np.maximum(z, tiny))
        z = z - e[c]
    return ll
