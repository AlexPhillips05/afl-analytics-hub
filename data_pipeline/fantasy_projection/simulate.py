"""Season simulation: each remaining game is played with its chance; a played game's score ~ Normal(expected x m, sd),
m = exp(eps - sigma^2 / 2) one mean-one strength multiplier per player per simulated season. Pure, vectorised."""
import warnings

import numpy as np

CHUNK = 200


def simulate_season(points_so_far, games_so_far, expected, sd, chance, sigma: float, n_sims: int = 2000,
                    seed: int = 0) -> dict[str, np.ndarray]:
    """expected / sd / chance: (players, slots), NaN expected (chance 0) where a player has no game in a slot.
    Returns per player: exp_games (remaining), rest_avg (if he plays; NaN with no chance), season_avg (mean over
    simulations of season points / season games), total (expected season points), and 10th/90th percentiles."""
    pts0, g0 = np.asarray(points_so_far, float), np.asarray(games_so_far, float)
    exp = np.nan_to_num(np.asarray(expected, float))
    sd = np.nan_to_num(np.asarray(sd, float))
    chance = np.where(np.isnan(np.asarray(expected, float)), 0.0, np.asarray(chance, float))
    exp_games = chance.sum(axis=1)
    rest_pts = (chance * exp).sum(axis=1)
    out = {"exp_games": exp_games, "total": pts0 + rest_pts,
           "rest_avg": np.divide(rest_pts, exp_games, out=np.full(len(exp), np.nan), where=exp_games > 0)}
    for key in ("season_avg", "avg_p10", "avg_p90", "total_p10", "total_p90"):
        out[key] = np.full(len(exp), np.nan)
    rng = np.random.default_rng(seed)
    for start in range(0, len(exp), CHUNK):
        sl = slice(start, start + CHUNK)
        m = len(exp[sl])
        mult = np.exp(rng.normal(0.0, sigma, (n_sims, m)) - sigma ** 2 / 2)
        plays = rng.random((n_sims, m, exp.shape[1])) < chance[sl][None]
        scores = rng.normal(exp[sl][None] * mult[..., None], sd[sl][None])
        pts = np.where(plays, scores, 0.0).sum(axis=2) + pts0[sl][None]
        games = plays.sum(axis=2) + g0[sl][None]
        avg = np.where(games > 0, pts / np.maximum(games, 1), np.nan)
        with warnings.catch_warnings():     # a player with no games at all has an all-NaN column
            warnings.simplefilter("ignore", RuntimeWarning)
            out["season_avg"][sl] = np.nanmean(avg, axis=0)
            out["avg_p10"][sl], out["avg_p90"][sl] = np.nanpercentile(avg, [10, 90], axis=0)
        out["total_p10"][sl], out["total_p90"][sl] = np.percentile(pts, [10, 90], axis=0)
    return out
