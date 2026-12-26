"""Link Squiggle market tips (raw_squiggle_tips) to our fixtures. Pure: no database.

A tip is matched to the fixture of the same season with the same two clubs (either way round: a neutral or
swapped-home game flips the chance and margin to our home side) whose local date is nearest the tip's game date,
within MAX_DAYS (teams can meet twice a season, and postponed games move).
"""
from dataclasses import dataclass
from datetime import date, datetime

from market.names import SQUIGGLE_TEAMS

MAX_DAYS = 3


@dataclass(frozen=True)
class MarketRow:
    game_id: int
    year: int
    date: str                 # Squiggle's game time as printed ("2025-03-16 12:35:00", local to the venue)
    hteam: str                # Squiggle names
    ateam: str
    hconfidence: float | None  # home win chance, 0-100
    hmargin: float | None


@dataclass(frozen=True)
class FixtureKey:
    fixture_id: str
    season: int
    local_date: date
    home_team: str            # AFL Tables names
    away_team: str


@dataclass(frozen=True)
class MarketTip:
    fixture_id: str
    home_win_prob: float      # for our fixture's home side, 0-1
    pred_home_margin: float | None
    squiggle_game_id: int


def link_market_tips(rows: list[MarketRow], fixtures: list[FixtureKey]) -> tuple[list[MarketTip], list[MarketRow]]:
    """(linked tips, rows that matched no fixture). Rows without a chance are dropped (nothing to show)."""
    by_pair: dict[tuple[int, frozenset[str]], list[FixtureKey]] = {}
    for f in fixtures:
        by_pair.setdefault((f.season, frozenset((f.home_team, f.away_team))), []).append(f)

    linked: list[MarketTip] = []
    unmatched: list[MarketRow] = []
    for row in rows:
        if row.hconfidence is None:
            continue
        home, away = SQUIGGLE_TEAMS.get(row.hteam), SQUIGGLE_TEAMS.get(row.ateam)
        played = datetime.strptime(row.date, "%Y-%m-%d %H:%M:%S").date()
        candidates = [] if home is None or away is None else by_pair.get((row.year, frozenset((home, away))), [])
        near = [f for f in candidates if abs((f.local_date - played).days) <= MAX_DAYS]
        if not near:
            unmatched.append(row)
            continue
        f = min(near, key=lambda f: (abs((f.local_date - played).days), f.fixture_id))
        p, margin = row.hconfidence / 100, row.hmargin
        if f.home_team != home:
            p, margin = 1 - p, None if margin is None else -margin
        linked.append(MarketTip(fixture_id=f.fixture_id, home_win_prob=p, pred_home_margin=margin,
                                squiggle_game_id=row.game_id))
    return linked, unmatched
