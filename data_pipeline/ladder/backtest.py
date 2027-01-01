"""What the model knew at each round of a past season: the ladder so far and a prediction for every game left.

One EloEngine runs chronologically; at each checkpoint (pre-season, then after each home-and-away round) it predicts
the remaining home-and-away games from its current ratings (EloEngine.predict changes no state), exactly as the live
projection does, then plays on. No checkpoint can see a later result. Pure: no database.
"""
import itertools
from dataclasses import dataclass, field
from datetime import date

from elo.config import EloConfig
from elo.engine import EloEngine
from elo.models import MatchResult
from ladder.calibration import share_remaining
from ladder.finals_state import Gaps, club_gaps
from ladder.simulate import Remaining
from ladder.standings import Game, standings


@dataclass(frozen=True)
class MarginLine:
    """A linear margin model on Elo inputs (the Elo baseline): intercept + elo_coef * elo_diff + vai_coef * vai_diff."""
    intercept: float
    elo_coef: float
    vai_coef: float

    def __call__(self, pre: dict[str, float]) -> float:
        return (self.intercept + self.elo_coef * (pre["home_rating"] - pre["away_rating"])
                + self.vai_coef * (pre["home_vai"] - pre["away_vai"]))


@dataclass(frozen=True)
class Checkpoint:
    season: int
    after_round: int | None        # None = before the season
    played: list[Game]
    remaining: list[Remaining]
    teams: list[str]               # name order (as the live projection)
    ratings: dict[str, float]      # each club's rating at the checkpoint (VAI excluded)
    as_of: date | None = None      # date of the last result included
    games: tuple[MatchResult, ...] = ()          # the remaining games (same order as `remaining`)
    pres: tuple[dict[str, float], ...] = ()      # EloEngine.predict output for each remaining game
    gaps: Gaps | None = field(default=None, compare=False)       # every pairing in a final, lineups excluded
    lineups: dict[str, float] = field(default_factory=dict)      # each club's mean lineup adjustment (Elo points)

    @property
    def share_remaining(self) -> float:
        return share_remaining(len(self.played), len(self.remaining))


def _game(match: MatchResult) -> Game:
    return Game(match.home_team, match.away_team, match.home_score, match.away_score)


def cut_points(home_away: list[MatchResult]) -> list[tuple[int | None, int]]:
    """(after_round, games played) per checkpoint, for chronological home-and-away games.

    After round r = the ladder as it stood when the first game of a later round began; a postponed game stays in the
    remaining games. A round that adds no new games adds no checkpoint, and a checkpoint with nothing left to play is
    dropped.
    """
    points: list[tuple[int | None, int]] = [(None, 0)]
    for r in sorted({x.round_number for x in home_away}):
        cut = next((i for i, x in enumerate(home_away) if x.round_number > r), len(home_away))
        if points[-1][1] < cut < len(home_away):
            points.append((r, cut))
    return points


def season_checkpoints(engine: EloEngine, season_matches: list[MatchResult], margin,
                       with_gaps: bool = False) -> list[Checkpoint]:
    """Checkpoints for one season; leaves `engine` having processed the whole season (finals too). `with_gaps`: with every
    pairing's gap, for simulating the finals."""
    home_away = [x for x in season_matches if not x.is_final]
    finals = [x for x in season_matches if x.is_final]
    season = season_matches[0].season
    teams = sorted({t for x in home_away for t in (x.home_team, x.away_team)})
    points, done = [], 0
    for after_round, cut in cut_points(home_away):
        engine.process_matches(home_away[done:cut])
        done = cut
        rest = home_away[cut:]
        pres = [engine.predict(x.home_team, x.away_team, x.venue, season) for x in rest]
        ratings = {}
        for x, pre in zip(rest, pres):
            ratings[x.home_team], ratings[x.away_team] = pre["home_rating"], pre["away_rating"]
        points.append(Checkpoint(
            season=season, after_round=after_round, played=[_game(x) for x in home_away[:cut]],
            remaining=[Remaining(x.home_team, x.away_team, float(p["expected_home_win_prob"]), float(margin(p)))
                       for x, p in zip(rest, pres)],
            teams=teams, ratings=ratings, as_of=home_away[cut - 1].date if cut else None,
            games=tuple(rest), pres=tuple(pres), gaps=club_gaps(engine, teams, season) if with_gaps else None,
        ))
    engine.process_matches(home_away[done:] + finals)
    return points


def backtest_checkpoints(matches: list[MatchResult], config: EloConfig, seasons: set[int],
                         margin, with_gaps: bool = False) -> dict[int, list[Checkpoint]]:
    """Checkpoints for each season in `seasons`; every season before them (and between) only warms the engine up."""
    engine = EloEngine(config)
    result = {}
    for season, group in itertools.groupby(matches, key=lambda x: x.season):
        if season > max(seasons):
            break
        group = list(group)
        if season in seasons:
            result[season] = season_checkpoints(engine, group, margin, with_gaps)
        else:
            engine.process_matches(group)
    return result


def final_places(season_matches: list[MatchResult]) -> dict[str, int]:
    """Each club's final home-and-away ladder place (0 = top)."""
    home_away = [x for x in season_matches if not x.is_final]
    teams = sorted({t for x in home_away for t in (x.home_team, x.away_team)})
    return {s.team: place for place, s in enumerate(standings([_game(x) for x in home_away], teams))}


def mean_totals(matches: list[MatchResult]) -> dict[int, float]:
    """Average home-and-away total score per season."""
    totals: dict[int, list[int]] = {}
    for x in matches:
        if not x.is_final:
            totals.setdefault(x.season, []).append(x.home_score + x.away_score)
    return {season: sum(v) / len(v) for season, v in totals.items()}
