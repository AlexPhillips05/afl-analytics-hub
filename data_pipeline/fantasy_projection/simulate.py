"""Season simulation: each remaining game is played with its chance; a played game's score ~ Normal(expected x m, sd),
m = exp(eps - sigma^2 / 2) one mean-one strength multiplier per player per simulated season. Availability offset
(spec 4): with tau > 0, one u ~ N(0, tau^2) per player per simulated season shifts every remaining game's chance on the
logit scale (sigmoid(logit p + b + u)), b chosen per game so its chance averaged over u is still p. Expected games are
unchanged; a simulated season tends to be "plays nearly everything" or "misses a run", as real seasons are. Pure,
vectorised."""
import warnings

import numpy as np

CHUNK = 200
MIN_AVERAGE_GAMES = 10     # a season average counts towards the chance of 100+ from this many games
HUNDRED = 100.0
_NODES, _WEIGHTS = np.polynomial.hermite.hermgauss(16)


def _sigmoid(x):
    return 1.0 / (1.0 + np.exp(-x))


def mean_preserving_shift(p, tau: float, steps: int = 8) -> np.ndarray:
    """b with E_u[sigmoid(logit p + b + u)] = p for u ~ N(0, tau^2) (Gauss-Hermite, Newton steps); 0 where p is 0 or 1
    (or tau is 0)."""
    p = np.asarray(p, float)
    b = np.zeros_like(p)
    inner = (p > 0) & (p < 1)
    if tau <= 0 or not inner.any():
        return b
    q = p[inner]
    logit = np.log(q / (1 - q))
    u = np.sqrt(2.0) * tau * _NODES                     # nodes for N(0, tau^2)
    w = _WEIGHTS / np.sqrt(np.pi)
    shift = np.zeros_like(q)
    for _ in range(steps):
        s = _sigmoid(logit[:, None] + shift[:, None] + u[None, :])
        mean = s @ w
        slope = (s * (1 - s)) @ w
        shift -= (mean - q) / np.maximum(slope, 1e-9)
    b[inner] = shift
    return b


def simulate_season(points_so_far, games_so_far, expected, sd, chance, sigma: float, n_sims: int = 2000,
                    seed: int = 0, tau: float = 0.0, keep: int = 0) -> dict[str, np.ndarray]:
    """expected / sd / chance: (players, slots), NaN expected (chance 0) where a player has no game in a slot.
    Returns per player: exp_games (remaining), rest_avg (if he plays; NaN with no chance), season_avg (mean over
    simulations of season points / season games, each game played at its expected score: the random scores average out
    to it, and leaving them out cuts a player's simulation noise from about 0.25 points to 0.01), total (expected season points), 10th/90th percentiles, and p_avg_100 (the share of
    simulated seasons averaging 100+, among those with 10+ games; NaN with none).
    `keep`: also return the first `keep` simulated seasons' games: `plays` and `scores` (keep, players, slots)."""
    pts0, g0 = np.asarray(points_so_far, float), np.asarray(games_so_far, float)
    exp = np.nan_to_num(np.asarray(expected, float))
    sd = np.nan_to_num(np.asarray(sd, float))
    chance = np.where(np.isnan(np.asarray(expected, float)), 0.0, np.asarray(chance, float))
    exp_games = chance.sum(axis=1)
    rest_pts = (chance * exp).sum(axis=1)
    out = {"exp_games": exp_games, "total": pts0 + rest_pts,
           "rest_avg": np.divide(rest_pts, exp_games, out=np.full(len(exp), np.nan), where=exp_games > 0)}
    for key in ("season_avg", "avg_p10", "avg_p90", "total_p10", "total_p90", "p_avg_100"):
        out[key] = np.full(len(exp), np.nan)
    rng = np.random.default_rng(seed)
    shift = mean_preserving_shift(chance, tau) if tau > 0 else None
    if keep:
        out["plays"] = np.zeros((min(keep, n_sims), *exp.shape), bool)
        out["scores"] = np.zeros((min(keep, n_sims), *exp.shape), np.float32)
    for start in range(0, len(exp), CHUNK):
        sl = slice(start, start + CHUNK)
        m = len(exp[sl])
        mult = np.exp(rng.normal(0.0, sigma, (n_sims, m)) - sigma ** 2 / 2)
        if tau > 0:
            c = chance[sl]
            inner = (c > 0) & (c < 1)
            base = np.where(inner, np.log(np.clip(c, 1e-12, 1) / np.clip(1 - c, 1e-12, 1)) + shift[sl], 0.0)
            u = rng.normal(0.0, tau, (n_sims, m))[..., None]
            p = np.where(inner[None], _sigmoid(base[None] + u), c[None])
            plays = rng.random((n_sims, m, exp.shape[1])) < p
        else:
            plays = rng.random((n_sims, m, exp.shape[1])) < chance[sl][None]
        scores = rng.normal(exp[sl][None] * mult[..., None], sd[sl][None])
        if keep:
            out["plays"][:, sl], out["scores"][:, sl] = plays[:keep], scores[:keep]
        pts = np.where(plays, scores, 0.0).sum(axis=2) + pts0[sl][None]
        games = plays.sum(axis=2) + g0[sl][None]
        avg = np.where(games > 0, pts / np.maximum(games, 1), np.nan)
        mean_pts = np.where(plays, exp[sl][None], 0.0).sum(axis=2) + pts0[sl][None]
        mean_avg = np.where(games > 0, mean_pts / np.maximum(games, 1), np.nan)
        enough = games >= MIN_AVERAGE_GAMES
        out["p_avg_100"][sl] = np.divide((enough & (avg >= HUNDRED)).sum(axis=0), enough.sum(axis=0),
                                         out=np.full(m, np.nan), where=enough.sum(axis=0) > 0)
        with warnings.catch_warnings():     # a player with no games at all has an all-NaN column
            warnings.simplefilter("ignore", RuntimeWarning)
            out["season_avg"][sl] = np.nanmean(mean_avg, axis=0)
            out["avg_p10"][sl], out["avg_p90"][sl] = np.nanpercentile(avg, [10, 90], axis=0)
        out["total_p10"][sl], out["total_p90"][sl] = np.percentile(pts, [10, 90], axis=0)
    return out
