"""Replaying the Brownlow projection over past seasons: the settings fit, the naive benchmark and the report
metrics. Pure."""
from dataclasses import replace

import numpy as np
import pandas as pd

from brownlow_projection.eligibility import blocked
from brownlow_projection.form import season_form
from brownlow_projection.season import PROJECTION_COLUMNS, SeasonData, Settings, as_of_round, project
from brownlow_projection.simulate import summarise

GRID_HALF_LIFE = (8.0, 12.0, 20.0, 32.0)   # first fit (3, 5, 8, 12) chose the 12 / 6 corner
GRID_SHRINK = (6.0, 12.0, 24.0)
GRID_SIGMA = (0.0, 0.25, 0.5, 0.75, 1.0, 1.5)   # per-player strength offset SD
FIT_SIMULATIONS = 2_000
PROB_FLOOR = 1e-4
TOP_N_TOTALS = 30
STAGES = ((0, 8, "rounds 0-8"), (9, 16, "rounds 9-16"), (17, 99, "rounds 17+"))
RELIABILITY_BINS = (0.0, 0.01, 0.05, 0.1, 0.2, 0.4, 0.6, 0.8, 1.0)


def seed_for(season: int, round_: int) -> int:
    return season * 100 + round_


def estimated_rounds(data: SeasonData) -> list[int]:
    """Rounds with at least one estimated game."""
    estimated = data.appearances[data.appearances["match_id"].isin(data.estimates["match_id"])]
    return sorted(int(r) for r in estimated["round_number"].unique())


def replay_season(data: SeasonData, settings: Settings, ineligible: dict[str, int],
                  sims: int) -> dict[int, pd.DataFrame]:
    """The projection as it stood after each estimated round. `ineligible` maps player id -> the round the ban
    came from; a player is blocked only in projections made from that round."""
    return {r: project(as_of_round(data, r), settings, blocked(ineligible, r), sims, seed_for(data.season, r))
            for r in estimated_rounds(data)}


def naive_projection(data: SeasonData, ineligible: set[str], sims: int, seed: int) -> pd.DataFrame:
    """Benchmark: votes so far + the player's votes per estimated game x club games left, with the real per-game
    vote uncertainty. Each estimated game gives votes V in {3, 2, 1, 0} with probabilities p3, p2, p1, so
    E[V] = 3 p3 + 2 p2 + p1 and Var[V] = 9 p3 + 4 p2 + p1 - E[V]^2. Total variance = the played games' variances +
    games left x the player's mean per-game variance (league-wide below 3 games); totals are normal."""
    est = data.estimates.merge(data.appearances[["match_id", "player_id", "team", "date"]],
                               on=["match_id", "player_id"])
    if est.empty:
        raise ValueError("No estimated games to project from")
    est = est.assign(var=9 * est["p3"] + 4 * est["p2"] + est["p1"] - est["expected_votes"] ** 2)
    per = est.groupby("player_id").agg(so_far=("expected_votes", "sum"), games=("expected_votes", "size"),
                                       var_sum=("var", "sum"), var_mean=("var", "mean"))
    team = est.sort_values(["date", "match_id"]).groupby("player_id")["team"].last().reindex(per.index)
    var_game = np.where(per["games"] >= 3, per["var_mean"], float(est["var"].mean()))
    left_by_club = pd.Series([club for _, a, b in data.unplayed for club in (a, b)], dtype=object).value_counts()
    left = team.map(left_by_club).fillna(0).to_numpy(dtype=float)
    so_far = per["so_far"].to_numpy(dtype=float)
    mean = so_far + so_far / per["games"].to_numpy(dtype=float) * left
    sd = np.sqrt(np.maximum(per["var_sum"].to_numpy(dtype=float) + left * var_game, 0.0))
    totals = mean + np.random.default_rng(seed).standard_normal((sims, len(per))) * sd
    players = per.index.tolist()
    is_blocked = np.array([p in ineligible for p in players], dtype=bool)
    return pd.DataFrame({"player_id": players, "team": team.to_numpy(), "votes_so_far": so_far,
                         **summarise(totals, is_blocked), "ineligible": is_blocked})[PROJECTION_COLUMNS]


def actual_results(votes: pd.Series, ineligible: set[str]) -> tuple[set[str], set[str]]:
    """(winners, top 3) from a season's actual votes (index player_id). Winners are the eligible players on the top
    eligible total; the top 3 is every player at or above the third-highest total."""
    eligible = votes[~votes.index.isin(ineligible)]
    winners = set(eligible.index[eligible == eligible.max()])
    third = votes.sort_values(ascending=False).iloc[min(2, len(votes) - 1)]
    return winners, set(votes.index[votes >= third])


def winner_log_loss(table: pd.DataFrame, winners: set[str]) -> float:
    p = min(float(table.set_index("player_id")["p_win"].reindex(sorted(winners)).fillna(0.0).sum()), 1.0)
    return float(-np.log(max(p, PROB_FLOOR)))


def top3_outcomes(table: pd.DataFrame, top3: set[str]) -> tuple[np.ndarray, np.ndarray]:
    """(p, y) for every projected player, plus a p of 0 for each actual top-3 player the projection left out."""
    p = table["p_top3"].to_numpy(dtype=float)
    y = table["player_id"].isin(top3).to_numpy()
    missing = len(top3 - set(table["player_id"]))
    return np.concatenate([p, np.zeros(missing)]), np.concatenate([y, np.ones(missing, dtype=bool)])


def log_loss(p: np.ndarray, y: np.ndarray) -> float:
    p = np.clip(p, PROB_FLOOR, 1 - PROB_FLOOR)
    return float(-np.mean(np.where(y, np.log(p), np.log(1 - p))))


def reliability(p: np.ndarray, y: np.ndarray) -> pd.DataFrame:
    """Binned predicted vs observed rates."""
    frame = pd.DataFrame({"p": p, "y": y.astype(float)})
    frame["bin"] = pd.cut(frame["p"], RELIABILITY_BINS, include_lowest=True)
    return frame.groupby("bin", observed=True).agg(n=("y", "size"), predicted=("p", "mean"), observed=("y", "mean"))


def total_errors(table: pd.DataFrame, votes: pd.Series, top_n: int = TOP_N_TOTALS) -> pd.DataFrame:
    """The top `top_n` by expected total with actual votes, error (actual - expected) and whether actual fell in
    the low-high range."""
    top = table.nlargest(top_n, "expected_total")[["player_id", "team", "expected_total", "low", "high"]].copy()
    top["actual"] = top["player_id"].map(votes).fillna(0).astype(float)
    top["error"] = top["actual"] - top["expected_total"]
    top["inside"] = (top["actual"] >= top["low"]) & (top["actual"] <= top["high"])
    return top.reset_index(drop=True)


def by_stage(errors: pd.DataFrame) -> pd.DataFrame:
    """MAE, bias and share inside low-high per stage, in STAGES order."""
    table = errors.groupby("stage").agg(mae=("error", lambda e: float(e.abs().mean())),
                                        bias=("error", "mean"), inside=("inside", "mean"))
    return table.reindex([name for _, _, name in STAGES if name in table.index])


def stage_of(round_: int) -> str:
    return next(name for first, last, name in STAGES if first <= round_ <= last)


def club_run_home(unplayed: list[tuple[str, str, str]], win_probs: dict[str, dict[str, float]]) -> pd.Series:
    """Each club's mean win probability over its remaining games (games without a probability skipped)."""
    pairs = [(club, win_probs[gid][club]) for gid, a, b in unplayed if gid in win_probs for club in (a, b)]
    return pd.DataFrame(pairs, columns=["team", "p"]).groupby("team")["p"].mean()


def no_history_form(datas: list[SeasonData], half_life: float) -> float:
    """Median end-of-season form of players who didn't play the season before."""
    values = []
    for d in datas:
        form = season_form(d.appearances, d.estimates, half_life)
        new = ~form.index.isin(set(d.prev_appearances["player_id"]))
        values.extend(form.loc[new, "avg"].tolist())
    return float(np.median(values))


def fit_settings(datas: list[SeasonData], votes: dict[int, pd.Series],
                 sims: int = FIT_SIMULATIONS) -> tuple[Settings, pd.DataFrame]:
    """Grid search over half-life and shrinkage by top-3 log loss over every replayed round of `datas`."""
    rows = []
    for half_life in GRID_HALF_LIFE:
        no_history = no_history_form(datas, half_life)
        for shrink in GRID_SHRINK:
            settings = Settings(half_life, shrink, no_history)
            ps, ys = [], []
            for d in datas:
                _, top3 = actual_results(votes[d.season], set())
                for table in replay_season(d, settings, {}, sims).values():
                    p, y = top3_outcomes(table, top3)
                    ps.append(p)
                    ys.append(y)
            loss = log_loss(np.concatenate(ps), np.concatenate(ys))
            rows.append((half_life, shrink, no_history, loss))
            print(f"  half-life {half_life:>4}, shrink {shrink:>3}: top-3 log loss {loss:.5f}", flush=True)
    grid = pd.DataFrame(rows, columns=["half_life", "shrink", "no_history", "top3_log_loss"])
    best = grid.loc[grid["top3_log_loss"].idxmin()]
    return Settings(float(best["half_life"]), float(best["shrink"]), float(best["no_history"])), grid


def fit_sigma(datas: list[SeasonData], votes: dict[int, pd.Series], base: Settings,
              sims: int = FIT_SIMULATIONS) -> tuple[Settings, pd.DataFrame]:
    """Grid search over the per-player offset SD by top-3 log loss over every replayed round of `datas`, with the
    other settings fixed at `base`. The mean winner log loss over rounds is reported too."""
    rows = []
    for sigma in GRID_SIGMA:
        settings = replace(base, sigma=sigma)
        ps, ys, winner_losses = [], [], []
        for d in datas:
            winners, top3 = actual_results(votes[d.season], set())
            for table in replay_season(d, settings, {}, sims).values():
                p, y = top3_outcomes(table, top3)
                ps.append(p)
                ys.append(y)
                winner_losses.append(winner_log_loss(table, winners))
        loss, winner = log_loss(np.concatenate(ps), np.concatenate(ys)), float(np.mean(winner_losses))
        rows.append((sigma, loss, winner))
        print(f"  sigma {sigma:>5}: top-3 log loss {loss:.5f}, winner log loss {winner:.4f}", flush=True)
    grid = pd.DataFrame(rows, columns=["sigma", "top3_log_loss", "winner_log_loss"])
    best = grid.loc[grid["top3_log_loss"].idxmin()]
    return replace(base, sigma=float(best["sigma"])), grid
