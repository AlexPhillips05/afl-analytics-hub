"""Ranges by simulation. TOG = expected TOG + a residual drawn from its status x era pool; each stat count ~
Poisson(TOG x quarter x rate x G), G = exp(sigma z - sigma^2 / 2) with z multivariate normal (stats move together).
Poisson-lognormal: negative-binomial-like overdispersion, sampled with plain numpy."""
from dataclasses import dataclass

import numpy as np

from fantasy.scoring import STATS, WEIGHT_VECTOR

MIN_ROWS = 500     # a line needs this many training rows for its own parameters (else "all")
CHUNK = 100        # rows simulated at once


@dataclass
class SimParams:
    sigma: dict[str, np.ndarray]
    corr: dict[str, np.ndarray]

    def for_line(self, line: str) -> tuple[np.ndarray, np.ndarray]:
        return self.sigma.get(line, self.sigma["all"]), self.corr.get(line, self.corr["all"])


def _nearest_correlation(c: np.ndarray) -> np.ndarray:
    values, vectors = np.linalg.eigh((c + c.T) / 2)
    fixed = vectors @ np.diag(np.clip(values, 1e-6, None)) @ vectors.T
    d = np.sqrt(np.diag(fixed))
    return fixed / np.outer(d, d)


def _fit_one(counts: np.ndarray, mu: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Method of moments. sigma: Var = mu + mu^2 (e^{sigma^2} - 1). Correlation: Poisson noise is independent across
    stats, so for i != j E[(c_i - mu_i)(c_j - mu_j)] = mu_i mu_j Cov(G_i, G_j), and for lognormal G
    Cov(G_i, G_j) = exp(sigma_i sigma_j rho_ij) - 1; solve for the latent rho (no attenuation by Poisson noise)."""
    excess = ((counts - mu) ** 2 - counts).sum(axis=0) / np.maximum((mu ** 2).sum(axis=0), 1e-12)
    excess = np.maximum(excess, 1e-6)
    sigma = np.sqrt(np.log1p(excess))
    resid = counts - mu
    cov_g = (resid.T @ resid) / np.maximum(mu.T @ mu, 1e-12)
    denom = np.outer(sigma, sigma)
    arg = 1.0 + cov_g
    ok = (arg > 0) & (denom > 1e-6)
    rho = np.where(ok, np.log(np.where(ok, arg, 1.0)) / np.where(ok, denom, 1.0), 0.0)
    rho = np.clip(np.nan_to_num(rho), -1.0, 1.0)
    np.fill_diagonal(rho, 1.0)
    return sigma, _nearest_correlation(rho)


def fit_sim_params(counts: np.ndarray, mu: np.ndarray, lines: np.ndarray) -> SimParams:
    """Fit per-stat sigma and latent correlation, overall ("all") and per line with >= MIN_ROWS rows.

    `mu` must be rate x ACTUAL exposure (actual TOG x quarter factor) of the training rows, so sigma excludes TOG
    variability; the draws add that separately from the TOG residual pools (no double count)."""
    counts, mu, lines = np.asarray(counts, float), np.asarray(mu, float), np.asarray(lines)
    sigma, corr = {}, {}
    sigma["all"], corr["all"] = _fit_one(counts, mu)
    for line in np.unique(lines):
        mask = lines == line
        if mask.sum() >= MIN_ROWS:
            sigma[str(line)], corr[str(line)] = _fit_one(counts[mask], mu[mask])
    return SimParams(sigma, corr)


def _draw(rng, tog, quarter, rates, pools, sigma, corr, n_draws) -> np.ndarray:
    resid = np.stack([rng.choice(p, n_draws) for p in pools])
    exposure = np.clip(tog[:, None] + resid, 1.0, 100.0) * quarter[:, None]
    z = rng.standard_normal((len(tog), n_draws, len(STATS))) @ np.linalg.cholesky(corr).T
    lam = rates[:, None, :] * exposure[:, :, None] * np.exp(sigma * z - sigma ** 2 / 2)
    return rng.poisson(lam) @ WEIGHT_VECTOR


def draw_scores(expected_tog, quarter, rates, tog_pools, sigma, corr, n_draws, seed=0) -> np.ndarray:
    """(rows, n_draws) simulated fantasy scores for rows sharing one sigma / corr."""
    rng = np.random.default_rng(seed)
    return _draw(rng, np.asarray(expected_tog, float), np.asarray(quarter, float), np.asarray(rates, float),
                 tog_pools, sigma, corr, n_draws)


def simulate_summary(expected_tog, quarter, rates, tog_pools, lines, params: SimParams, n_draws=5000,
                     seed=0) -> dict[str, np.ndarray]:
    """Mean and 10th / 50th / 90th percentiles of each row's simulated score, CHUNK rows at a time."""
    rng = np.random.default_rng(seed)
    tog, quarter, rates, lines = (np.asarray(expected_tog, float), np.asarray(quarter, float),
                                  np.asarray(rates, float), np.asarray(lines))
    out = {k: np.empty(len(tog)) for k in ("mean", "p10", "p50", "p90")}
    for line in np.unique(lines):
        sigma, corr = params.for_line(str(line))
        idx = np.flatnonzero(lines == line)
        for start in range(0, len(idx), CHUNK):
            rows = idx[start:start + CHUNK]
            draws = _draw(rng, tog[rows], quarter[rows], rates[rows], [tog_pools[r] for r in rows], sigma, corr,
                          n_draws)
            out["mean"][rows] = draws.mean(axis=1)
            out["p10"][rows], out["p50"][rows], out["p90"][rows] = np.percentile(draws, [10, 50, 90], axis=1)
    return out
