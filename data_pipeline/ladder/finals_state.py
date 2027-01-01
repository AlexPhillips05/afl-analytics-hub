"""What the finals simulation needs to know at a point of a season: every pairing's Elo gap, each club's lineup
adjustment, the finals already drawn (their tips) and the finals already played. Pure: no database."""
from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from datetime import date

import numpy as np

from elo.config import EloConfig
from elo.engine import EloEngine
from elo.models import MatchResult
from ladder.finals import GRAND_FINAL_GROUND, STAGE_OF_CODE, FinalsInputs, finals_weeks, host_ground
from ladder.standings import Game

Gaps = tuple[np.ndarray, np.ndarray]   # [host, visitor] at the host's ground, and at the Grand Final ground


@dataclass(frozen=True)
class Tip:
    """A stored tip of the season, home-and-away or final."""
    round_number: int        # the fixture's: finals weeks follow the last home-and-away round
    home: str
    away: str
    home_win_prob: float
    home_lineup: float       # Elo points (0: none)
    away_lineup: float
    played: bool


@dataclass(frozen=True)
class FinalsPoint:
    """A season once its home-and-away games are done: after `week` weeks of finals."""
    season: int
    week: int
    last_round: int          # the last home-and-away round
    as_of: date | None
    played: list[Game]       # the home-and-away games
    teams: list[str]
    gaps: Gaps
    finals: list[MatchResult]

    @property
    def after_round(self) -> int:
        return self.last_round + self.week


def club_gaps(engine: EloEngine, teams: list[str], season: int) -> Gaps:
    """Every pairing's rating + VAI gap as the engine stands (a club against itself: 0)."""
    pairs = [(i, j) for i in range(len(teams)) for j in range(len(teams)) if i != j]
    out = []
    for venue in (lambda t: host_ground(t, season), lambda t: GRAND_FINAL_GROUND):
        gap = np.zeros((len(teams), len(teams)))
        values = engine.predict_gaps([(teams[i], teams[j], venue(teams[i])) for i, j in pairs], season)
        for (i, j), value in zip(pairs, values):
            gap[i, j] = value
        out.append(gap)
    return out[0], out[1]


def club_lineups(tips: Iterable[Tip]) -> dict[str, float]:
    """Each club's lineup adjustment for the finals: the mean over its unplayed games, else its latest tip's."""
    unplayed: dict[str, list[float]] = {}
    latest: dict[str, tuple[int, float]] = {}
    for tip in tips:
        for team, value in ((tip.home, tip.home_lineup), (tip.away, tip.away_lineup)):
            if not tip.played:
                unplayed.setdefault(team, []).append(value)
            if team not in latest or tip.round_number >= latest[team][0]:
                latest[team] = (tip.round_number, value)
    return {t: sum(unplayed[t]) / len(unplayed[t]) if t in unplayed else value for t, (_, value) in latest.items()}


def finals_inputs(season: int, teams: list[str], gaps: Gaps, lineups: dict[str, float],
                  last_round: int | None = None, tips: Iterable[Tip] = (),
                  finals: Iterable[MatchResult] = ()) -> FinalsInputs:
    """`tips` from rounds after `last_round` (None while home-and-away games remain) are finals; a draw in `finals`
    decides nothing (the replay does)."""
    index = {t: i for i, t in enumerate(teams)}
    shift = np.array([lineups.get(t, 0.0) for t in teams])
    shift = shift[:, None] - shift[None, :]
    weeks = finals_weeks(season)
    drawn = {}
    for tip in tips:
        if last_round is not None and last_round < tip.round_number <= last_round + len(weeks):
            p = min(max(tip.home_win_prob, 1e-6), 1 - 1e-6)
            key = (weeks[tip.round_number - last_round - 1], index[tip.home], index[tip.away])
            drawn[key] = 400 * float(np.log10(p / (1 - p)))
    results = {}
    for m in finals:
        if m.home_score != m.away_score:
            winner = m.home_team if m.home_score > m.away_score else m.away_team
            pair = sorted((index[m.home_team], index[m.away_team]))
            results[(STAGE_OF_CODE[m.round_code], *pair)] = index[winner]
    return FinalsInputs(gap=gaps[0] + shift, grand_final_gap=gaps[1] + shift, tips=drawn, results=results)


def weeks_played(season: int, finals: Iterable[MatchResult]) -> int:
    """The latest finals week with a result (0: none)."""
    weeks = finals_weeks(season)
    return max((weeks.index(STAGE_OF_CODE[m.round_code]) + 1 for m in finals), default=0)


def finals_points(matches: list[MatchResult], config: EloConfig, seasons: set[int]) -> Iterator[FinalsPoint]:
    """For each season: its final ladder, then after each week of finals. Ratings as they stood at the time."""
    engine = EloEngine(config)
    for season in sorted({m.season for m in matches}):
        if season > max(seasons):
            return
        games = [m for m in matches if m.season == season]
        if season not in seasons:
            engine.process_matches(games)
            continue
        home_away = [m for m in games if not m.is_final]
        teams = sorted({t for m in home_away for t in (m.home_team, m.away_team)})
        played = [Game(m.home_team, m.away_team, m.home_score, m.away_score) for m in home_away]
        engine.process_matches(home_away)
        done: list[MatchResult] = []
        for week in range(len(finals_weeks(season)) + 1):
            if week:
                new = [m for m in games if m.is_final and weeks_played(season, [m]) == week]
                engine.process_matches(new)
                done = done + new
            yield FinalsPoint(season, week, max(m.round_number for m in home_away), (done or home_away)[-1].date, played,
                              teams, club_gaps(engine, teams, season), done)
