"""What the Classic squad solver (frontend/lib/classic-squad) needs: each player's price and, round by round, his chance
of playing and what he should score. Prices are AFL Fantasy's; everything else is ours. Ownership is never served."""
from datetime import datetime
from typing import NamedTuple

from app.classic import ClassicRow

# Each season's rules (AFL Fantasy's 2027 guidelines). squad: in the line, bench included; one utility besides.
RULES = {2027: {"cap": 18_400_000, "squad": {"DEF": 8, "MID": 10, "RUC": 3, "FWD": 8},
                "field": {"DEF": 6, "MID": 8, "RUC": 2, "FWD": 6}, "bye_best": 18}}
CLUBS = 18
AHEAD = 6                            # the rounds the expected price change covers
RECENT = 4                           # with his next game, the five scores a price is made of


class RoundGames(NamedTuple):
    round: int
    first_bounce: datetime
    clubs: set[str]


def rounds_left(games: list[RoundGames], after_round: int, now: datetime) -> list[RoundGames]:
    """Rounds from Round 1 after `after_round` with no game started: a round under way can't be picked for."""
    return [g for g in games if g.round > max(after_round, 0) and g.first_bounce > now]


def build_squad(rows: list[ClassicRow], left: list[RoundGames], projected: dict[str, dict[int, tuple]],
                named: dict[str, dict[str, float]], recent: dict[str, list[float]], prices: dict[str, dict[int, float]],
                magic: dict[int, float]) -> dict:
    """`projected`: player -> round -> (chance of playing, score if he plays). `named`, for the first round left:
    club -> player -> chance from its team sheet (not on it: 0). `prices`: player -> round -> projected price after it,
    and `magic`: round -> magic number; both empty when price figures are off."""
    numbers = [g.round for g in left]
    due = {r for rounds in prices.values() for r in rounds}
    ahead = max((r for r in due if numbers and r < numbers[0] + AHEAD), default=None)
    worth = [r.price / r.priced_at for r in rows if r.priced_at]
    all_known = ahead and all(r in magic for r in numbers)
    return {
        "rounds": numbers, "bye_rounds": [g.round for g in left if len(g.clubs) < CLUBS],
        "ahead": ahead, "sheets": sorted(named) if left else [],
        "magic": worth[0] if worth and ahead else None,
        "magic_ahead": [magic[r] for r in numbers] if all_known else [],
        "players": [_player(r, left, projected.get(r.player_id, {}), named, recent.get(r.player_id, []),
                            prices.get(r.player_id, {}).get(ahead)) for r in rows if r.positions],
    }


def _player(r: ClassicRow, left: list[RoundGames], projected: dict[int, tuple], named: dict[str, dict[str, float]],
            recent: list[float], later: float | None) -> dict:
    games = []
    for i, g in enumerate(left):
        if r.team not in g.clubs:
            games.append(None)                                         # a bye
            continue
        chance, score = projected.get(g.round, (0.0, None))
        if i == 0 and r.team in named:
            chance = named[r.team].get(r.player_id, 0.0)
        games.append((round(chance, 3), round(score or 0.0, 1)))     # no projection: only a sheet gives a chance
    return {"player_id": r.player_id, "name": r.name, "team": r.team, "positions": list(r.positions), "price": r.price,
            "avg": r.avg, "breakeven": r.breakeven, "recent": recent,
            "gain": None if later is None else round(later - r.price), "games": games}
