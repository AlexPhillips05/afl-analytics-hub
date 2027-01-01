"""Three travel terms per game, home side minus away side. Fixed definitions, not tuned. Pure."""
from collections.abc import Sequence

import pandas as pd

from elo.models import MatchResult
from elo.venues import team_state, venue_state
from tip_experiments.distance import trip_km

LONG_KM = 1300.0
SHORT_REST_DAYS = 6
TRAVEL_TERMS = ("long_short", "long_after_away", "home_after_long")


def _side(team: str, match: MatchResult, last: tuple | None) -> tuple[float, float, float]:
    """`last` = (season, date, was away, was a long trip) of the club's previous game."""
    if last is None or last[0] != match.season:
        return 0.0, 0.0, 0.0
    _, last_date, last_away, last_long = last
    short = (match.date - last_date).days <= SHORT_REST_DAYS
    long = trip_km(team, match.venue) >= LONG_KM
    at_home = venue_state(match.venue) == team_state(team)
    return float(long and short), float(long and last_away), float(at_home and last_long and short)


def travel_terms(matches: Sequence[MatchResult]) -> pd.DataFrame:
    """Indexed by match_id. `matches` must be chronological, with dates and venues."""
    last: dict[str, tuple] = {}
    rows = {}
    for m in matches:
        home, away = (_side(t, m, last.get(t)) for t in (m.home_team, m.away_team))
        rows[m.match_id] = [h - a for h, a in zip(home, away)]
        for t in (m.home_team, m.away_team):
            last[t] = (m.season, m.date, venue_state(m.venue) != team_state(t), trip_km(t, m.venue) >= LONG_KM)
    return pd.DataFrame.from_dict(rows, orient="index", columns=list(TRAVEL_TERMS))
