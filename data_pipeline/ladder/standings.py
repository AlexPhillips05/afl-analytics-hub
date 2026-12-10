"""AFL ladder rules (home-and-away games only). Pure: no database, no randomness.

4 points per win, 2 per draw; percentage = points for / points against x 100. Order: points, percentage, points for,
then club name. backend/app/main.py applies the same order to its SQL standings; keep the two in step.
"""
from dataclasses import dataclass

WIN_POINTS = 4
DRAW_POINTS = 2


@dataclass(frozen=True)
class Game:
    home: str
    away: str
    home_score: int
    away_score: int


@dataclass(frozen=True)
class Standing:
    team: str
    played: int
    wins: int
    losses: int
    draws: int
    points_for: int
    points_against: int

    @property
    def points(self) -> int:
        return WIN_POINTS * self.wins + DRAW_POINTS * self.draws

    @property
    def percentage(self) -> float:
        if self.points_against == 0:
            return float("inf") if self.points_for > 0 else 0.0
        return self.points_for / self.points_against * 100


def finals_spots(season: int) -> int:
    """Top 10 from 2026 (7th to 10th play the Wildcard round), top 8 before."""
    return 10 if season >= 2026 else 8


def standings(games: list[Game], teams: list[str]) -> list[Standing]:
    """The ladder after `games`, every club in `teams` listed (clubs without a game sit level on zero)."""
    tally = {t: [0, 0, 0, 0, 0, 0] for t in teams}   # played, wins, losses, draws, for, against
    for g in games:
        for team, scored, conceded in ((g.home, g.home_score, g.away_score), (g.away, g.away_score, g.home_score)):
            row = tally[team]
            row[0] += 1
            row[1] += scored > conceded
            row[2] += scored < conceded
            row[3] += scored == conceded
            row[4] += scored
            row[5] += conceded
    table = [Standing(t, *row) for t, row in tally.items()]
    return sorted(table, key=lambda s: (-s.points, -s.percentage, -s.points_for, s.team))
