"""Debiasing a played game's scores so a random season offset keeps every player's expected votes. Pure.

Adding a random offset delta to Plackett–Luce scores isn't mean-preserving (the softmax is non-linear): a favourite's
expected votes fall. For a game with stored estimates we solve for scores s* with E_delta[EV_i(s* + delta)] = EV_i(s)
for every player i, where EV = 3 P3 + 2 P2 + P1, by a fixed-point iteration over one fixed set of offset draws (common
random numbers), so the simulation can nudge played games too without moving their mean.

The draws come in antithetic pairs (D, -D): each is still N(0, sigma), and the pairs cancel the offset's first-order
effect, so 400 draws give the accuracy of a few thousand independent ones. The step is on logit(EV / 3), not log EV:
the two agree for players with few expected votes, but log EV crawls for a dominant favourite (EV near its ceiling of
3), taking 100+ iterations where logit takes about 20. Both stop at the same point (mean = target)."""
import zlib

import numpy as np

VOTES = np.array([3.0, 2.0, 1.0])
DRAWS = 400       # offset draws the mean is taken over (200 antithetic pairs)
TOL = 1e-3        # largest |mean expected votes - target| accepted, in votes
MAX_ITER = 60
FLOOR = 1e-12

_CACHE: dict[tuple, np.ndarray] = {}


def batch_expected_votes(S: np.ndarray) -> np.ndarray:
    """(R, n) scores for R draws of one game -> (R, n) exact Plackett–Luce expected votes (3 P3 + 2 P2 + P1).
    The algebra of brownlow.plackett_luce.vote_probabilities with a leading batch axis."""
    S = np.asarray(S, dtype=float)
    tiny = np.finfo(float).tiny
    n = S.shape[1]
    e = np.exp(S - S.max(axis=1, keepdims=True))
    z = e.sum(axis=1, keepdims=True)                          # (R, 1)
    p3 = e / z
    rest1 = np.maximum(z - e, tiny)                           # weight left after j takes the 3-vote
    A = (p3 / rest1)[:, :, None] * e[:, None, :]              # A[r, j, k] = P(3 to j, 2 to k)
    diag = np.eye(n, dtype=bool)[None]
    A = np.where(diag, 0.0, A)
    p2 = A.sum(axis=1)
    D = np.maximum(z[:, :, None] - e[:, :, None] - e[:, None, :], tiny)   # weight left after j and k
    B = np.where(diag, 0.0, A / D)
    p1 = e * (B.sum(axis=(1, 2))[:, None] - B.sum(axis=2) - B.sum(axis=1))
    return 3.0 * p3 + 2.0 * p2 + p1


def _logit_votes(ev: np.ndarray) -> np.ndarray:
    """logit(EV / 3), floored away from 0 and 3."""
    return np.log(np.maximum(ev, FLOOR)) - np.log(np.maximum(3.0 - ev, FLOOR))


def debias_scores(s: np.ndarray, sigma: float, seed: int, draws: int = DRAWS, tol: float = TOL,
                  max_iter: int = MAX_ITER) -> np.ndarray:
    """Scores s* whose mean expected votes under N(0, sigma) offsets equal the expected votes of `s`."""
    s = np.asarray(s, dtype=float)
    if sigma == 0:
        return s
    half = np.random.default_rng(seed).normal(0.0, sigma, ((draws + 1) // 2, len(s)))
    offsets = np.vstack([half, -half])
    target = batch_expected_votes(s[None, :])[0]
    s_star = s.copy()
    for _ in range(max_iter):
        m = batch_expected_votes(s_star[None, :] + offsets).mean(axis=0)
        if np.abs(m - target).max() < tol:
            return s_star
        s_star = s_star + _logit_votes(target) - _logit_votes(m)
    raise RuntimeError(f"Debiasing did not converge in {max_iter} iterations (max error "
                       f"{np.abs(m - target).max():.2e}, sigma {sigma})")


def seed_for(match_id) -> int:
    return zlib.crc32(str(match_id).encode())


def debiased_game_scores(match_id, player_ids, s: np.ndarray, sigma: float) -> np.ndarray:
    """debias_scores for one game, cached by (match_id, sigma, players) so replays solve each game once."""
    key = (match_id, float(sigma), tuple(player_ids))
    if key not in _CACHE:
        _CACHE[key] = debias_scores(s, sigma, seed_for(match_id))
    return _CACHE[key]
