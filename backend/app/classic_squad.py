"""What the Classic squad solver (frontend/lib/classic-squad) needs: each player's price and, round by round, his chance
of playing and what he should score. Prices and ownership are AFL Fantasy's; everything else is ours."""
from collections.abc import Iterable
from datetime import datetime
from typing import NamedTuple

from app.classic import ClassicRow

# Each season's rules (AFL Fantasy's 2027 guidelines). squad: in the line, bench included; one utility besides.
# trades: a round, more in the mid-season bye rounds.
RULES = {2027: {"cap": 18_400_000, "squad": {"DEF": 8, "MID": 10, "RUC": 3, "FWD": 8},
                "field": {"DEF": 6, "MID": 8, "RUC": 2, "FWD": 6}, "bye_best": 18,
                "trades": {"usual": 2, "bye": 3, "bye_rounds": range(11, 16)}}}
CLUBS = 18
AHEAD = 6                            # the rounds the expected price change covers
RECENT = 4                           # with his next game, the five scores a price is made of


class RoundGames(NamedTuple):
    round: int
    first_bounce: datetime
    games: list[tuple[str, str, datetime]]     # (home, away, start), by start time

    @property
    def clubs(self) -> set[str]:
        return {club for game in self.games for club in game[:2]}


def rounds_left(games: list[RoundGames], after_round: int, now: datetime) -> list[RoundGames]:
    """Rounds from Round 1 after `after_round` with no game started: a round under way can't be picked for."""
    return [g for g in games if g.round > max(after_round, 0) and g.first_bounce > now]


def rounds_gone(games: list[RoundGames], left: list[RoundGames]) -> list[RoundGames]:
    """Rounds from Round 1 that have started, one under way included."""
    return [g for g in games if g.round >= 1 and g not in left]


def trades_for(rounds: Iterable[int], trades: dict) -> list[int]:
    """Trades allowed before each round. They don't carry over; before Round 1 any change is free."""
    return [0 if r == 1 else trades["bye"] if r in trades["bye_rounds"] else trades["usual"] for r in rounds]


def build_past(gone: list[RoundGames], players: list[str], projected: dict[int, dict[str, float]],
               scores: dict[int, dict[str, float]], prices: dict[int, dict[str, int]],
               ground: dict[int, dict[str, float]]) -> tuple[dict, dict[str, list]]:
    """(the rounds gone, player -> per round gone (his price for it, its real change after it, what we projected just
    before his game, what he scored, his time on ground)). Each of the four is round -> player -> figure."""
    def figures(player: str, r: int) -> tuple:
        price, after = prices.get(r, {}).get(player), prices.get(r + 1, {}).get(player)
        guess = projected.get(r, {}).get(player)
        return (price, None if price is None or after is None else after - price,
                None if guess is None else round(guess, 1), scores.get(r, {}).get(player),
                ground.get(r, {}).get(player))
    board = {"rounds": [{"round": g.round, "bye": len(g.clubs) < CLUBS, "scored": bool(scores.get(g.round))}
                        for g in gone],
             "fixtures": _fixtures(set(), gone)}
    return board, {p: [figures(p, g.round) for g in gone] for p in players}


def season_averages(averages: dict[int, dict[str, float]], season: int) -> tuple[int, dict[str, float]]:
    """(the season they are from, player -> average): this season's once anybody has played, last season's until then."""
    return (season, averages[season]) if averages.get(season) else (season - 1, averages.get(season - 1, {}))


def _fixtures(clubs: set[str], left: list[RoundGames]) -> dict[str, list[dict | None]]:
    """club -> its game in each round left; None on a bye. Playing twice in a round, its first game counts."""
    out: dict[str, list[dict | None]] = {club: [None] * len(left) for club in clubs.union(*(g.clubs for g in left))}
    for i, g in enumerate(left):
        for home, away, start in g.games:
            out[home][i] = out[home][i] or {"opponent": away, "home": True, "start": start}
            out[away][i] = out[away][i] or {"opponent": home, "home": False, "start": start}
    return out


def build_squad(rows: list[ClassicRow], left: list[RoundGames], projected: dict[str, dict[int, tuple]],
                named: dict[int, dict[str, dict[str, float]]], recent: dict[str, list[float]],
                prices: dict[str, dict[int, float]], magic: dict[int, float],
                sheets: set[str] | frozenset[str] = frozenset()) -> dict:
    """`projected`: player -> round -> (chance of playing, score if he plays). `named`: round -> club -> player ->
    chance from a team sheet, its own round's or an earlier one's; it replaces the projected chance. `sheets`: clubs
    whose sheet for the first round left is out (not on it: 0). `prices`: player -> round -> projected price after it,
    and `magic`: round -> magic number; both empty when price figures are off."""
    numbers = [g.round for g in left]
    due = {r for rounds in prices.values() for r in rounds}
    ahead = max((r for r in due if numbers and r < numbers[0] + AHEAD), default=None)
    worth = [r.price / r.priced_at for r in rows if r.priced_at]
    all_known = ahead and all(r in magic for r in numbers)
    return {
        "rounds": numbers, "bye_rounds": [g.round for g in left if len(g.clubs) < CLUBS],
        "ahead": ahead, "sheets": sorted(sheets),
        "fixtures": _fixtures({r.team for r in rows if r.positions}, left),
        "magic": worth[0] if worth and ahead else None,
        "magic_ahead": [magic[r] for r in numbers] if all_known else [],
        "players": [_player(r, left, projected.get(r.player_id, {}), named, sheets, recent.get(r.player_id, []),
                            prices.get(r.player_id, {}), ahead) for r in rows if r.positions],
    }


def _player(r: ClassicRow, left: list[RoundGames], projected: dict[int, tuple],
            named: dict[int, dict[str, dict[str, float]]], sheets: set[str] | frozenset[str], recent: list[float],
            prices: dict[int, float], ahead: int | None) -> dict:
    games = []
    for i, g in enumerate(left):
        if r.team not in g.clubs:
            games.append(None)                                         # a bye
            continue
        chance, score = projected.get(g.round, (0.0, None))
        not_named = 0.0 if i == 0 and r.team in sheets else chance
        chance = named.get(g.round, {}).get(r.team, {}).get(r.player_id, not_named)
        games.append((round(chance, 3), round(score or 0.0, 1)))     # no projection: only a sheet gives a chance
    return {"player_id": r.player_id, "name": r.name, "team": r.team, "positions": list(r.positions), "price": r.price,
            "avg": None if r.avg is None else round(r.avg, 4), "owned": r.owned, "breakeven": r.breakeven,
            "recent": recent,
            "last_change": None if r.last_price is None else r.price - r.last_price,
            "gain": None if ahead not in prices else round(prices[ahead] - r.price),
            "gains": [None if g.round not in prices else round(prices[g.round] - r.price) for g in left[:AHEAD]]
            if ahead else [], "games": games}
