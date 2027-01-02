"""AFL Fantasy Classic: each player's price beside what we project for him. Prices are AFL Fantasy's; everything else is
ours (data_pipeline/fantasy_classic)."""
from datetime import datetime, timedelta
from typing import NamedTuple

AHEAD = (3, 6)                       # projected prices shown this many rounds on
OLD_AFTER = timedelta(days=10)


class ClassicRow(NamedTuple):
    player_id: str
    name: str
    team: str
    positions: list[str]
    price: int
    last_price: int | None           # the round before
    priced_at: float | None
    breakeven: float | None
    avg: float | None                # projected average over the games left
    games: float | None
    owned: float | None = None       # % of AFL Fantasy's teams with him


def is_old(fetched: datetime, price_round: int, after_round: int, remaining_rounds: int, now: datetime) -> bool:
    """Whether the prices have missed a round, while the season is on: still for a round already played (the file can
    stop changing and still download), or fetched over ten days ago."""
    return after_round >= 0 and remaining_rounds > 0 and (price_round <= after_round or now - fetched > OLD_AFTER)


def prices_fit(price_round: int, after_round: int) -> bool:
    """Whether the prices are for the round the projection looks ahead to; breakevens and projected prices need that."""
    return price_round == max(after_round, 0) + 1


def build_classic(rows: list[ClassicRow], projected: dict[str, dict[int, tuple]], after_round: int) -> dict:
    """`projected`: player -> round -> (price, 10th percentile, 90th percentile). `after_round`: -1 pre-season."""
    have = {r for rounds in projected.values() for r in rounds}
    ahead = [r for n in AHEAD if (r := max(after_round, 0) + n) in have]
    return {"ahead": ahead, "players": [_player(r, projected.get(r.player_id, {}), ahead) for r in rows]}


def _player(r: ClassicRow, rounds: dict[int, tuple], ahead: list[int]) -> dict:
    return {
        "player_id": r.player_id, "name": r.name, "team": r.team, "positions": list(r.positions), "price": r.price,
        "last_change": None if r.last_price is None else r.price - r.last_price,
        "priced_at": r.priced_at, "breakeven": r.breakeven, "avg": r.avg, "games": r.games,
        "value": None if r.avg is None or r.priced_at is None else r.avg - r.priced_at,
        "owned": r.owned,
        "ahead": [{"price": rounds[n][0], "change": rounds[n][0] - r.price, "low": rounds[n][1], "high": rounds[n][2]}
                  if n in rounds else None for n in ahead],
    }
