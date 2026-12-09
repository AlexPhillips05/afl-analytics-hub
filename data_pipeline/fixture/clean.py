from dataclasses import dataclass
from datetime import date, datetime
from zoneinfo import ZoneInfo

import pandas as pd

from fixture.names import AFL_API_TEAMS, map_team, map_venue

PLACEHOLDER = "PLACEHOLDER"  # AFL API status: provisional date, or finals teams not yet known


@dataclass(frozen=True)
class FixtureGame:
    id: str                 # AFL API provider id, e.g. "CD_M20270140101"
    season: int
    round_number: int       # AFL API numbering: Opening Round = 0, finals follow the last H&A round
    round_name: str
    is_final: bool
    start_time: datetime    # UTC, timezone-aware
    time_confirmed: bool
    local_date: date        # the date at the venue (matches AFL Tables dates)
    home_team: str          # AFL Tables names
    away_team: str
    venue: str | None       # None while to be confirmed


def is_final_round(abbreviation: str) -> bool:
    """Home-and-away rounds are "OR" (Opening Round) and "Rd N"; everything else (WF, QE, FW1, SF, PF, GF) is finals."""
    return not (abbreviation == "OR" or abbreviation.startswith("Rd "))


def clean_fixture(raw: pd.DataFrame) -> list[FixtureGame]:
    """raw_afl_fixture rows -> fixture games in start-time order.

    Unplayed finals whose teams aren't known yet ("Winner of QF1", "1st") are skipped. Any other unknown team or
    venue name raises, so a new club or ground is added deliberately.
    """
    games = []
    for r in raw.sort_values(["utc_start_time", "id"]).itertuples(index=False):
        if r.status == PLACEHOLDER and (r.home_team not in AFL_API_TEAMS or r.away_team not in AFL_API_TEAMS):
            continue
        start = pd.Timestamp(r.utc_start_time).tz_convert("UTC").to_pydatetime()
        games.append(FixtureGame(
            id=r.provider_id, season=int(r.season), round_number=int(r.round_number), round_name=r.round_name,
            is_final=is_final_round(r.round_abbreviation), start_time=start, time_confirmed=r.status != PLACEHOLDER,
            local_date=start.astimezone(ZoneInfo(r.venue_timezone)).date(),
            home_team=map_team(r.home_team), away_team=map_team(r.away_team), venue=map_venue(r.venue),
        ))
    return games
