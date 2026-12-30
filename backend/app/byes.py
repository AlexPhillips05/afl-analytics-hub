"""Bye planner: the clubs without a game in each home-and-away round, and the leading fantasy players who miss it.

The Opening Round (round 0) is never a bye: only some clubs play in it, and the others start in Round 1.
"""
from collections import Counter, defaultdict
from datetime import date
from typing import NamedTuple

TOP = 100       # players counted, by projected season average


class ByeGame(NamedTuple):
    round: int
    date: date
    home: str
    away: str


def build_byes(games: list[ByeGame], players: list[dict]) -> dict:
    """`players`: the season's leading players, best first (each with `team`)."""
    played: dict[int, Counter] = defaultdict(Counter)
    dates: dict[int, list[date]] = defaultdict(list)
    for g in games:
        played[g.round].update((g.home, g.away))
        dates[g.round].append(g.date)
    clubs = sorted({club for teams in played.values() for club in teams})
    rounds = []
    for r in sorted(r for r in played if r > 0):
        off = [c for c in clubs if c not in played[r]]
        if off:
            rounds.append({"round": r, "first_date": min(dates[r]), "last_date": max(dates[r]), "clubs": off,
                           "players": [p for p in players if p["team"] in off]})
    return {
        "rounds": rounds,
        "clubs": [{"team": c, "byes": [r["round"] for r in rounds if c in r["clubs"]]} for c in clubs],
        "opening_round": sorted(played[0]) if 0 in played else [],
        "doubles": [{"round": r, "clubs": twice} for r in sorted(played)
                    if (twice := sorted(c for c, n in played[r].items() if n > 1))],
    }
