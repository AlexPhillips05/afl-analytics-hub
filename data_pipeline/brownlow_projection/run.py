"""Project the current season's Brownlow count from its live estimates and store the latest round."""
from dataclasses import dataclass
from datetime import datetime

import pandas as pd

from brownlow_projection.calibration import SETTINGS
from brownlow_projection.eligibility import INELIGIBLE, blocked, resolve
from brownlow_projection.replay import seed_for
from brownlow_projection.season import APPEARANCE_COLUMNS, SeasonData, latest_round, project
from brownlow_projection.simulate import keep_rows
from db.brownlow_projections import (BACKTEST, LIVE, count_fixtures, latest_live_season, read_appearances,
                                     read_estimates, read_model_version, read_unplayed, replace_round,
                                     season_counted)

SIMULATIONS = 10_000


@dataclass(frozen=True)
class BrownlowRun:
    season: int
    round: int
    table: pd.DataFrame     # the stored rows, by expected total


def live_season_data(conn, season: int) -> SeasonData:
    apps = read_appearances(conn, season - 1, season)
    prev_estimates = read_estimates(conn, season - 1, LIVE)
    if prev_estimates.empty:
        prev_estimates = read_estimates(conn, season - 1, BACKTEST)
    data = SeasonData(season, apps.loc[apps["season"] == season, APPEARANCE_COLUMNS],
                      read_estimates(conn, season, LIVE), read_unplayed(conn, season),
                      apps.loc[apps["season"] == season - 1, APPEARANCE_COLUMNS], prev_estimates)
    played, unplayed = data.appearances["match_id"].nunique(), len(data.unplayed)
    fixtures = count_fixtures(conn, season)
    if played + unplayed != fixtures:
        raise ValueError(f"{season}: {played} played games with player stats + {unplayed} unplayed fixtures != "
                         f"{fixtures} home-and-away fixtures; run load_fixture.py and load_player_matches.py")
    return data


def project_live(conn, team_ids: dict[str, int], now: datetime, sims: int = SIMULATIONS) -> BrownlowRun | None:
    """None in the off-season (no live estimates, or the season already counted)."""
    season = latest_live_season(conn)
    if season is None or season_counted(conn, season):
        return None
    data = live_season_data(conn, season)
    if latest_round(data) is None:
        return None
    round_ = int(data.appearances["round_number"].max())   # the latest played round, even if awaiting votes
    ineligible = blocked(resolve([e for e in INELIGIBLE if e.season == season],
                                 read_appearances(conn, season, season)).get(season, {}), round_)
    table = keep_rows(project(data, SETTINGS, ineligible, sims, seed_for(season, round_)))
    replace_round(conn, season, round_, LIVE, table, team_ids, sims, now, read_model_version(conn, season, LIVE))
    return BrownlowRun(season, round_, table.sort_values("expected_total", ascending=False))
