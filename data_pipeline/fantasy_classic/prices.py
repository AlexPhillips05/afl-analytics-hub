"""AFL Fantasy Classic's price formula, fitted on every price and score of 2025 (AFL Fantasy doesn't publish it).

    new price = old x (0.75 + 0.25 x missing) + 0.25 x M x (5a + 4b + 3c + 2d + e) / 15

a to e: his latest five scores this season, latest first. A game he hasn't played yet counts at his current price:
`missing` is the weight of those. A player who doesn't play keeps his price. M, the magic number (dollars per point), is
the value that leaves the total price of everyone who played that round unchanged, so it follows from the scores: cheap
players scoring well push it down, as in early 2026. Typical error over 9,379 price changes: $332, mostly
rounding. Pure.

Seasons with an Opening Round: a player who played in it and in Round 1 has two moves after Round 1, one for each game.
Treating it as a round before Round 1 gives that."""
import numpy as np

WEIGHTS = np.array([5, 4, 3, 2, 1]) / 15
MOVE = 0.25            # how far a price moves towards what his scores are worth
ROUND_TO = 1000
# Dollars per point of last season's average in the starting prices (price / average of players with 10+ games).
START_MAGIC = {2022: 8386, 2023: 8855, 2024: 9026, 2025: 10260, 2026: 10490, 2027: 10625}


def weigh(scores) -> tuple[np.ndarray, np.ndarray]:
    """(weighted points, weight of the games not played yet) along the last axis of `scores`: five, latest first,
    NaN for a game not played."""
    scores = np.asarray(scores, float)
    have = ~np.isnan(scores)
    return np.where(have, scores, 0.0) @ WEIGHTS, 1.0 - have @ WEIGHTS


def magic_number(old, points, missing) -> float:
    """M for one round from everyone who played in it: their total price stays the same. NaN if nobody scored."""
    total = float(np.sum(points))
    return float(np.sum((1 - np.asarray(missing)) * np.asarray(old)) / total) if total > 0 else float("nan")


def next_price(old, points, missing, magic):
    """The price after a game, unrounded."""
    return (1 - MOVE + MOVE * np.asarray(missing)) * old + MOVE * magic * np.asarray(points)


def breakeven(price, recent, magic) -> np.ndarray:
    """The next score that leaves `price` unchanged. `recent`: (players, 5) scores before it, latest first,
    NaN: none."""
    recent = np.asarray(recent, float)
    after = np.concatenate([np.zeros((len(recent), 1)), recent[:, :4]], axis=1)      # his next game, scoring 0
    points, missing = weigh(after)
    return ((1 - missing) * np.asarray(price, float) / magic - points) / WEIGHTS[0]


def simulate_prices(price, recent, plays, scores) -> tuple[np.ndarray, np.ndarray]:
    """Prices through simulated rounds. `price` (players,), `recent` (players, 5) as breakeven's, `plays` and `scores`
    (sims, players, rounds). Returns (prices after each round (sims, players, rounds), magic number (sims, rounds))."""
    sims, n, rounds = plays.shape
    old = np.tile(np.asarray(price, float), (sims, 1))
    last = np.tile(np.asarray(recent, float), (sims, 1, 1))
    out = np.empty((sims, n, rounds), np.float32)
    magic = np.full((sims, rounds), np.nan)
    for r in range(rounds):
        on = plays[:, :, r]
        now = np.concatenate([np.round(scores[:, :, r, None]), last[:, :, :4]], axis=2)
        points, missing = weigh(now)
        total = np.where(on, points, 0.0).sum(axis=1)
        worth = np.where(on, (1 - missing) * old, 0.0).sum(axis=1)
        magic[:, r] = np.divide(worth, total, out=np.full(sims, np.nan), where=total > 0)
        new = np.round(next_price(old, points, missing, magic[:, r, None]) / ROUND_TO) * ROUND_TO
        move = on & np.isfinite(new)
        old = np.where(move, new, old)
        last = np.where(move[:, :, None], now, last)
        out[:, :, r] = old
    return out, magic
