"""Upcoming rows for every remaining game of a season, and the spread of each game's score. Pure."""
import numpy as np
import pandas as pd

from fantasy.load import UPCOMING_COLUMNS
from fantasy.scoring import STATS, WEIGHT_VECTOR
from fantasy.tog import residual_keys

SCHEDULE_COLUMNS = ("game_key", "season", "round_number", "date", "home_team", "away_team", "home_win_prob")
# Named position for a player with no games, from his first fantasy position (or its fallback line).
REPRESENTATIVE_POSITION = {"DEF": "HBFL", "MID": "C", "RUC": "RK", "FWD": "HFFL"}


def upcoming_rows(players: pd.DataFrame, schedule: pd.DataFrame) -> pd.DataFrame:
    """players (player_id, team, position) x their club's games in `schedule` -> UPCOMING_COLUMNS + status
    ("expected"), in date order. team_win_prob is NaN where the game has no tip."""
    sides = []
    for home in (True, False):
        side = schedule.rename(columns={"home_team": "team" if home else "opponent",
                                        "away_team": "opponent" if home else "team"})
        p = side["home_win_prob"].astype(float)
        sides.append(side.assign(is_home=home, team_win_prob=p if home else 1 - p))
    games = pd.concat(sides, ignore_index=True)
    rows = games.merge(players[["player_id", "team", "position"]], on="team")
    rows["is_final"] = False
    rows["status"] = "expected"
    rows["date"] = pd.to_datetime(rows["date"])
    rows = rows.sort_values(["date", "game_key", "team", "player_id"], kind="stable").reset_index(drop=True)
    return rows[[*UPCOMING_COLUMNS, "status"]]


def score_sd(model, features: pd.DataFrame, expected: pd.DataFrame) -> np.ndarray:
    """SD of each row's fantasy score under the model's simulation, analytically: Poisson-lognormal stat counts with
    correlated multipliers (Var = w'[diag(mu) C diag(mu)]w + sum w^2 mu, C = exp(sigma sigma' * rho) - 1) plus the
    time-on-ground spread (score scales with TOG; the residual pool's variance)."""
    mu = expected[list(STATS)].to_numpy(float)
    lines = features["line"].to_numpy()
    var = np.empty(len(mu))
    for line in np.unique(lines):
        mask = lines == line
        sigma, corr = model.sim.for_line(str(line))
        cov_g = np.exp(np.outer(sigma, sigma) * corr) - 1.0
        wm = mu[mask] * WEIGHT_VECTOR
        var[mask] = np.einsum("ni,ij,nj->n", wm, cov_g, wm) + (mu[mask] * WEIGHT_VECTOR ** 2).sum(axis=1)
    keys = residual_keys(features)
    pool_var = {k: float(np.var(model.tog.residual_pool(k))) for k in keys.unique()}
    tog = expected["expected_tog"].to_numpy(float)
    score = expected["expected_score"].to_numpy(float)
    var += (score / np.maximum(tog, 1.0)) ** 2 * keys.map(pool_var).to_numpy(float)
    return np.sqrt(var)
