"""The live season projection's inputs from the database, shared by project_fantasy_season.py and project_fantasy.py (so
the next-game projections move by the same season averages the rankings show). Reads only."""
import sys
from datetime import date

import pandas as pd

from db.fantasy_lists import read_club_lists, read_dates_of_birth, read_latest_position_map
from db.fantasy_projections import last_completed_round, read_remaining_schedule
from db.new_players import read_listed_positions, read_other_form, read_player_drafts
from db.injuries import read_injury_reports
from fantasy_projection.injury_effect import injury_input
from fantasy_projection.new_players import NewPlayerData, NewPlayers, project
from fantasy_projection.season import SeasonInputs, projection_inputs
from fantasy_projection.season_model import season_averages


def read_new_player_data(conn, games: pd.DataFrame, lists: pd.DataFrame, dob: dict) -> NewPlayerData:
    """Everything the new-player model reads. `games`: games_frame() of every played game."""
    form, practice = read_other_form(conn)
    return NewPlayerData(games, lists, dob, read_player_drafts(conn), read_listed_positions(conn), form, practice)


def new_player_projection(conn, cal, games: pd.DataFrame, season: int) -> NewPlayers | None:
    """The new-player model's projections, or None when it isn't adopted or has no draft entries (with a warning)."""
    settings = getattr(cal, "new_players", None)
    if settings is None:
        return None
    data = read_new_player_data(conn, games, read_club_lists(conn), read_dates_of_birth(conn))
    new = project(data, season, settings)
    if new.rows.empty:
        print("New-player model: nothing to go on (run fetch_drafts.R and load_drafts.py); projecting without it.",
              file=sys.stderr)
        return None
    # Last off-season's data can be missing while older seasons are enough to project from, so say so. Practice matches
    # aren't checked: there are none until they are played.
    last = season - 1
    if not (data.drafts["year"] == last).any():
        print(f"Warning: new-player model: no {last} draft entries (fetch_drafts.R, load_drafts.py).", file=sys.stderr)
    if "form" in settings.groups and not (data.form["season"] == last).any():
        print(f"Warning: new-player model: no {last} state league or under-18 stats (fetch_other_competitions.R, "
              "fetch_wafl_stats.R).", file=sys.stderr)
    return new


def live_inputs(conn, model, cal, games: pd.DataFrame, season: int, today: date, ramp,
                new_players: NewPlayers | None = None) -> SeasonInputs:
    """`games`: games_frame() of every played game; `ramp`: fantasy.ramp.load_ramp(); `new_players`:
    new_player_projection()."""
    lists, dob = read_club_lists(conn), read_dates_of_birth(conn)
    day = pd.Timestamp(today)
    injuries = injury_input(read_injury_reports(conn, season), day, season, getattr(cal, "injury_table", None))
    averages = season_averages(games, lists, dob, season) if getattr(cal, "season_model", False) else None
    return projection_inputs(model, cal.availability, games, lists, dob, season, last_completed_round(conn, season), day,
                             read_remaining_schedule(conn, season), read_latest_position_map(conn, season), injuries,
                             ramp=ramp, level=getattr(cal, "level", False),
                             low_minutes=getattr(cal, "low_minutes", False), season_model=averages,
                             new_players=new_players)
