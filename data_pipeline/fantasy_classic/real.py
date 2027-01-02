"""The price formula against this season's real prices: the real magic number of each round, and how far out the formula
is. Pure. Breakevens use the last round's real magic number (the one projected pre-season ran 1-3.5% low from Round 6
of 2025), and nothing is shown while the formula misses by more than MAX_MEDIAN_ERROR."""
from typing import NamedTuple

import numpy as np
import pandas as pd

from fantasy_classic.check import MAX_MEDIAN_ERROR, formula_errors
from fantasy_classic.prices import MOVE, weigh

MIN_PLAYERS = 50            # price moves needed to measure a round's magic number
MIN_ROUNDS = 3              # rounds priced before last round's magic number is judged


class Real(NamedTuple):
    magic: float | None     # the last round's, None if it can't be measured
    formula_error: float    # median $ error of the last round's prices with their own magic number (NaN: not measured)
    in_use_error: float     # the same over every round so far with the round before's, as the breakevens use
    rounds: int             # rounds measured
    price_round: int = 1    # the round the latest prices are for

    @property
    def problem(self) -> str | None:
        """Why breakevens and projected prices shouldn't be shown, or None."""
        if self.magic is None and self.price_round > 1:
            return "last round's price moves couldn't be measured"
        if self.formula_error > MAX_MEDIAN_ERROR:
            return f"the price formula was ${self.formula_error:,.0f} out last round"
        if self.rounds >= MIN_ROUNDS and self.in_use_error > MAX_MEDIAN_ERROR:
            return f"prices worked out a round ahead were ${self.in_use_error:,.0f} out this season"
        return None


def scores_by_round(games: pd.DataFrame, season: int) -> dict[str, dict[int, float]]:
    """player -> round -> his home-and-away score this season."""
    g = games[(games["season"] == season) & ~games["is_final"].astype(bool) & games["fantasy_points"].notna()]
    out: dict[str, dict[int, float]] = {}
    for player, r, points in zip(g["player_id"], g["round_number"], g["fantasy_points"]):
        out.setdefault(player, {})[int(r)] = float(points)
    return out


def real_magic(prices: dict[int, dict[str, int]], scores: dict[str, dict[int, float]]) -> dict[int, float]:
    """round -> the magic number its price moves were made with: the median over its players. `prices`: round ->
    player -> price for it."""
    out = {}
    for r in sorted(prices):
        after, found = prices.get(r + 1, {}), []
        for player, old in prices[r].items():
            played = scores.get(player, {})
            if r < 1 or r not in played or player not in after:
                continue
            latest = [played[k] for k in sorted(played, reverse=True) if k <= r][:5]
            points, missing = weigh(latest + [np.nan] * (5 - len(latest)))
            if points > 0:
                found.append((after[player] - (1 - MOVE + MOVE * missing) * old) / (MOVE * points))
        if len(found) >= MIN_PLAYERS:
            out[r] = float(np.median(found))
    return out


def compare(prices: dict[int, dict[str, int]], scores: dict[str, dict[int, float]], price_round: int) -> Real:
    """How the formula has done before `price_round`, the round the latest prices are for. Players who played in an
    Opening Round are left out of Round 1, when their prices move twice."""
    prices = {r: {p: v for p, v in by.items() if r != 1 or 0 not in scores.get(p, {})} for r, by in prices.items()}
    magic = real_magic({r: p for r, p in prices.items() if r <= price_round}, scores)
    actual: dict[str, dict[int, int]] = {}
    for r, by_player in prices.items():
        for player, price in by_player.items():
            actual.setdefault(player, {})[r] = price
    last = price_round - 1
    own = formula_errors(actual, scores, {last: magic[last]} if last in magic else {})
    before = formula_errors(actual, scores, {r: magic[r - 1] for r in magic if r - 1 in magic})
    return Real(magic.get(last), float(own.median()), float(before.median()), len(magic), price_round)
