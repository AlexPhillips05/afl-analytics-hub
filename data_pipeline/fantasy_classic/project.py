"""Projected Classic prices: the season simulation's own games and scores put through the price formula, so prices and
averages agree. Pure.

A round's prices are for the round still to come, so they hold every game before it. Prices that haven't caught up with
the last completed round aren't projected from (fantasy_classic/live.py checks). A game of an earlier round still to
play (postponed, or its result not in yet) is left out: priced with the next round it would stand in for the whole
league."""
from typing import NamedTuple

import numpy as np
import pandas as pd

from fantasy_classic.prices import START_MAGIC, breakeven, simulate_prices
from fantasy_projection.season import SeasonInputs

KEEP = 500                  # simulated seasons priced
# The 2025 check (check_classic_prices.py, data/classic_prices_check.json) failed on the magic number projected
# pre-season ($3,150 median error, limit $2,000) and passed on the projected prices. Shown with the last round's real
# magic number for breakevens (the developer's decision, 2027-01-01); live.py stops both if real prices disagree.
SHOW_BREAKEVENS = True
SHOW_PRICES = True


class ClassicProjection(NamedTuple):
    values: pd.DataFrame        # player_id, price, priced_at, breakeven
    prices: pd.DataFrame        # player_id, round, price, price_p10, price_p90: after that round's games
    magic: dict[int, float]     # round -> mean simulated magic number


def recent_scores(games: pd.DataFrame, season: int, before_round: int, ids: list[str]) -> np.ndarray:
    """(players, 5): each player's latest home-and-away scores this season before `before_round`, latest first, NaN
    for a game not played."""
    g = games[(games["season"] == season) & ~games["is_final"].astype(bool) & (games["round_number"] < before_round)
              & games["fantasy_points"].notna()].sort_values("date", ascending=False, kind="stable")
    out = np.full((len(ids), 5), np.nan)
    at = {p: i for i, p in enumerate(ids)}
    for player, scores in g.groupby("player_id")["fantasy_points"]:
        if player in at:
            latest = scores.to_numpy(float)[:5]
            out[at[player], :len(latest)] = latest
    return out


def by_round(rounds: pd.DataFrame, ids: list[str], plays: np.ndarray, scores: np.ndarray):
    """(round numbers, plays, scores) with the simulation's slots (each player's nth game) moved to rounds. A bye has no
    game. An Opening Round game that isn't a player's first was postponed (two in 2025) and moves no price. A second
    game in a round replaces the first (only the last round of 2025)."""
    numbers = sorted(int(r) for r in rounds["round_number"].unique())
    at, column = {p: i for i, p in enumerate(ids)}, {r: c for c, r in enumerate(numbers)}
    g = rounds[rounds["slot"].notna() & rounds["player_id"].isin(at)]
    g = g[~((g["round_number"] == 0) & (g["slot"] > 0))].sort_values("slot", kind="stable")
    who = g["player_id"].map(at).to_numpy(int)
    slot, col = g["slot"].to_numpy(int), g["round_number"].astype(int).map(column).to_numpy(int)
    on = np.zeros((len(plays), len(ids), len(numbers)), bool)
    points = np.zeros(on.shape, np.float32)
    on[:, who, col], points[:, who, col] = plays[:, who, slot], scores[:, who, slot]
    return numbers, on, points


def project_prices(inputs: SeasonInputs, sim: dict, prices: dict[str, int], recent: np.ndarray,
                   season: int, price_round: int, real_magic: float | None = None) -> ClassicProjection:
    """`sim`: season.simulated(..., keep=KEEP); `prices`: each player's price for `price_round`; `recent`:
    recent_scores for inputs.players, in that order. Players without a price are left out, and so don't count towards
    the magic number. `real_magic`: the last round's (real.py), for what a price stands for and breakevens; None (before
    Round 1 is priced) takes the first projected one."""
    everyone = inputs.players["player_id"].tolist()
    chosen = sorted((i for i, p in enumerate(everyone) if p in prices), key=lambda i: everyone[i])
    ids = [everyone[i] for i in chosen]
    price = np.array([prices[p] for p in ids], float)
    r = inputs.rounds["round_number"]
    opening = (r == 0) & (inputs.after_round < 0)          # pre-season, the Opening Round comes before Round 1's price
    numbers, plays, scores = by_round(inputs.rounds[(r >= price_round) | opening], ids, sim["plays"][:, chosen],
                                      sim["scores"][:, chosen])
    after, magic = simulate_prices(price, recent[chosen], plays, scores)
    means = {r: float(np.nanmean(magic[:, c])) for c, r in enumerate(numbers) if np.isfinite(magic[:, c]).any()}
    now = real_magic or next(iter(means.values()))
    start = START_MAGIC.get(season) if inputs.after_round < 0 else None
    values = pd.DataFrame({"player_id": ids, "price": price.astype(int), "priced_at": price / (start or now),
                           "breakeven": breakeven(price, recent[chosen], now)})
    low, high = np.percentile(after, [10, 90], axis=0)
    table = pd.DataFrame({"player_id": np.repeat(ids, len(numbers)), "round": np.tile(numbers, len(ids)),
                          "price": after.mean(axis=0, dtype=float).ravel(), "price_p10": low.ravel(),
                          "price_p90": high.ravel()})
    return ClassicProjection(values, table, means)
