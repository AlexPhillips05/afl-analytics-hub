"""Play the finals of every simulated season: each club's chance of reaching each week and of winning the flag. Pure.

Bracket: top 10 from 2026, when 7th v 10th and 8th v 9th play the Wildcard round first (the lower-placed winner then
meets 5th, the other 6th); top 8 before. Week one: 1 v 4, 2 v 3, 5 v 8, 6 v 7. Semi-finals: the loser of 1 v 4 meets the
winner of 5th's game, the loser of 2 v 3 the winner of 6th's. Preliminary finals: the winner of 1 v 4 meets the second
semi's winner, the winner of 2 v 3 the first's. The higher-placed club hosts.

A game's chance is the Elo logistic on the gap between the clubs at the host's ground (rating + VAI + lineup) plus the
run's own strength offsets, the ones its home-and-away games used. Ratings don't move within a run, as on the ladder.
A final already played is fixed; one that has a tip uses the tip's gap.
"""
from collections.abc import Mapping
from dataclasses import dataclass, field

import numpy as np

from elo.venues import team_state
from ladder.standings import finals_spots

WILDCARD, WEEK_ONE, SEMI, PRELIM, GRAND_FINAL = "wildcard", "week_one", "semi", "prelim", "grand_final"
GRAND_FINAL_GROUND = "M.C.G."
STAGE_OF_CODE = {"WF": WILDCARD, "QF": WEEK_ONE, "EF": WEEK_ONE, "SF": SEMI, "PF": PRELIM, "GF": GRAND_FINAL}


def finals_weeks(season: int) -> list[str]:
    """The season's finals weeks, first to last."""
    weeks = [WEEK_ONE, SEMI, PRELIM, GRAND_FINAL]
    return [WILDCARD, *weeks] if finals_spots(season) == 10 else weeks


def host_ground(team: str, season: int) -> str:
    """Where a club hosts a final: its big home ground that season; the M.C.G. for every Victorian club."""
    if team == "GWS":
        return "Sydney Showground"
    if team == "Gold Coast":
        return "Carrara"
    return {"VIC": GRAND_FINAL_GROUND, "NSW": "S.C.G.", "QLD": "Gabba",
            "SA": "Adelaide Oval" if season >= 2014 else "Football Park",
            "WA": "Perth Stadium" if season >= 2018 else "Subiaco"}[team_state(team)]


@dataclass(frozen=True)
class FinalsInputs:
    """Clubs by index (the order of the simulation's `teams`); gaps in Elo points, the first club's side of it."""
    gap: np.ndarray                 # gap[host, visitor] at the host's finals ground, home advantage and lineups included
    grand_final_gap: np.ndarray     # the same at the Grand Final ground
    tips: Mapping[tuple[str, int, int], float] = field(default_factory=dict)      # (week, a, b) -> gap, drawn finals
    results: Mapping[tuple[str, int, int], int] = field(default_factory=dict)     # (week, a, b) -> winner


@dataclass(frozen=True)
class FinalsChance:
    """Share of runs in which the club gets that far. Before 2026 `last8` equals `finals`."""
    team: str
    finals: float
    top4: float
    last8: float
    last6: float
    prelim: float
    grand_final: float
    premier: float


class _Weeks:
    def __init__(self, place: np.ndarray, offsets: np.ndarray, inputs: FinalsInputs, rng: np.random.Generator):
        self.place, self.offsets, self.inputs, self.rng = place, offsets, inputs, rng
        self.runs = np.arange(len(place))
        self.unused = set(inputs.results)

    def play(self, week: str, a: np.ndarray, b: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """(winner, loser) of a v b in every run."""
        higher = self.place[self.runs, a] < self.place[self.runs, b]
        host, visitor = np.where(higher, a, b), np.where(higher, b, a)
        gaps = self.inputs.grand_final_gap if week == GRAND_FINAL else self.inputs.gap
        gap = gaps[host, visitor].astype(float)
        for (w, i, j), tip in self.inputs.tips.items():
            if w == week:
                gap = np.where((host == i) & (visitor == j), tip, np.where((host == j) & (visitor == i), -tip, gap))
        gap = gap + self.offsets[self.runs, host] - self.offsets[self.runs, visitor]
        host_wins = self.rng.random(len(self.runs)) < 1 / (1 + 10 ** (-gap / 400))
        for (w, i, j), winner in self.inputs.results.items():
            if w == week:
                this = ((host == i) & (visitor == j)) | ((host == j) & (visitor == i))
                if this.any():
                    self.unused.discard((w, i, j))
                    host_wins = np.where(this, host == winner, host_wins)
        return np.where(host_wins, host, visitor), np.where(host_wins, visitor, host)


def play_finals(order: np.ndarray, offsets: np.ndarray, teams: list[str], spots: int, inputs: FinalsInputs,
                rng: np.random.Generator) -> list[FinalsChance]:
    """`order[run, place]` = club index on the simulated ladder; `offsets[run, club]` = strength offsets (Elo)."""
    runs, n = order.shape
    place = np.empty_like(order)
    np.put_along_axis(place, order, np.broadcast_to(np.arange(n), order.shape), axis=-1)
    weeks = _Weeks(place, offsets, inputs, rng)
    seed = [order[:, i] for i in range(spots)]

    if spots == 10:
        first, _ = weeks.play(WILDCARD, seed[6], seed[9])
        second, _ = weeks.play(WILDCARD, seed[7], seed[8])
        first_lower = place[weeks.runs, first] > place[weeks.runs, second]
        fifths, sixths = np.where(first_lower, first, second), np.where(first_lower, second, first)
    else:
        fifths, sixths = seed[7], seed[6]
    qf1_won, qf1_lost = weeks.play(WEEK_ONE, seed[0], seed[3])
    qf2_won, qf2_lost = weeks.play(WEEK_ONE, seed[1], seed[2])
    ef1_won, _ = weeks.play(WEEK_ONE, seed[4], fifths)
    ef2_won, _ = weeks.play(WEEK_ONE, seed[5], sixths)
    sf1_won, _ = weeks.play(SEMI, qf1_lost, ef1_won)
    sf2_won, _ = weeks.play(SEMI, qf2_lost, ef2_won)
    pf1_won, _ = weeks.play(PRELIM, qf1_won, sf2_won)
    pf2_won, _ = weeks.play(PRELIM, qf2_won, sf1_won)
    premier, _ = weeks.play(GRAND_FINAL, pf1_won, pf2_won)
    if weeks.unused:
        games = ", ".join(f"{teams[i]} v {teams[j]} ({w})" for w, i, j in sorted(weeks.unused))
        raise ValueError(f"Finals played that don't fit the bracket: {games}")

    def share(*clubs: np.ndarray) -> np.ndarray:
        return sum(np.bincount(c, minlength=n) for c in clubs) / runs

    table = {
        "finals": share(*seed), "top4": share(*seed[:4]), "last8": share(*seed[:6], fifths, sixths),
        "last6": share(*seed[:4], ef1_won, ef2_won), "prelim": share(qf1_won, qf2_won, sf1_won, sf2_won),
        "grand_final": share(pf1_won, pf2_won), "premier": share(premier),
    }
    return [FinalsChance(team, **{k: float(v[i]) for k, v in table.items()}) for i, team in enumerate(teams)]
