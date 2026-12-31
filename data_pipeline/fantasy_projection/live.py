"""The live season projection's inputs from the database, shared by project_fantasy_season.py and project_fantasy.py (so
the next-game projections move by the same season averages the rankings show). Reads only."""
from datetime import date

import pandas as pd

from db.fantasy_lists import read_club_lists, read_dates_of_birth, read_latest_position_map
from db.fantasy_projections import last_completed_round, read_remaining_schedule
from db.injuries import read_injury_reports
from fantasy_projection.injury_effect import injury_input
from fantasy_projection.season import SeasonInputs, projection_inputs
from fantasy_projection.season_model import season_averages


def live_inputs(conn, model, cal, games: pd.DataFrame, season: int, today: date, ramp) -> SeasonInputs:
    """`games`: games_frame() of every played game; `ramp`: fantasy.ramp.load_ramp()."""
    lists, dob = read_club_lists(conn), read_dates_of_birth(conn)
    day = pd.Timestamp(today)
    injuries = injury_input(read_injury_reports(conn, season), day, season, getattr(cal, "injury_table", None))
    averages = season_averages(games, lists, dob, season) if getattr(cal, "season_model", False) else None
    return projection_inputs(model, cal.availability, games, lists, dob, season, last_completed_round(conn, season), day,
                             read_remaining_schedule(conn, season), read_latest_position_map(conn, season), injuries,
                             ramp=ramp, level=getattr(cal, "level", False),
                             low_minutes=getattr(cal, "low_minutes", False), season_model=averages)
