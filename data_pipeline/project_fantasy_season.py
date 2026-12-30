"""Live fantasy season projection for the latest fixtured season (source "live"): after the last completed round
(-1 pre-season). Replaces that round's season rows and every live round row of the season; prints the top 10.

Usage (from the repo root, data_pipeline venv active; run by update_round.sh after load_fantasy_lists.py):
    python data_pipeline/project_fantasy_season.py
"""
import sys
from contextlib import closing
from datetime import datetime, timezone

import pandas as pd

from db.connection import connect
from db.fantasy_lists import (latest_fixtured_season, read_benchmark_averages, read_club_lists, read_dates_of_birth,
                              read_latest_position_map, read_player_names, read_team_ids)
from db.injuries import read_injury_reports
from db.fantasy_projections import (last_completed_round, read_remaining_schedule, replace_round_projections,
                                    replace_season_projections)
from db.player_matches import read_player_matches
from fantasy.artifact import load as load_model
from fantasy.load import games_frame
from fantasy.ramp import RAMP_PATH, load_ramp
from fantasy_projection.calibration import LIVE_PATH, adjustment, load
from fantasy_projection.injury_effect import injury_input
from fantasy_projection.level import check, target_average
from fantasy_projection.season import league_average, projection_inputs, round_rows, summarise
from fantasy_projection.season_model import season_averages
from train_fantasy import MODEL_PATH

SIMULATIONS = 2000


def main() -> int:
    try:
        model, cal = load_model(MODEL_PATH), load(LIVE_PATH)
    except FileNotFoundError as e:
        print(e, file=sys.stderr)
        return 1
    with closing(connect()) as conn:
        season = latest_fixtured_season(conn)
        lists = read_club_lists(conn)
        if lists[lists["season"] == season].empty:
            print(f"No {season} club lists: run fetch_squads.R and load_fantasy_lists.py.", file=sys.stderr)
            return 1
        games = games_frame(read_player_matches(conn), {})
        after_round = last_completed_round(conn, season)
        schedule = read_remaining_schedule(conn, season)
        today = pd.Timestamp(datetime.now(timezone.utc).date())
        injuries = injury_input(read_injury_reports(conn, season), today, season, getattr(cal, "injury_table", None))
        ramp = load_ramp()
        if not RAMP_PATH.exists():
            print("No ramp-up fit (data/fantasy_ramp.joblib): run fit_fantasy_ramp.py; projecting without it.",
                  file=sys.stderr)
        dob = read_dates_of_birth(conn)
        averages = season_averages(games, lists, dob, season) if getattr(cal, "season_model", False) else None
        inputs = projection_inputs(model, cal.availability, games, lists, dob, season,
                                   after_round, today, schedule, read_latest_position_map(conn, season), injuries,
                                   ramp=ramp, level=getattr(cal, "level", False),
                                   low_minutes=getattr(cal, "low_minutes", False), season_model=averages)
        target = target_average(games[games["date"] <= today], season)
        if target is not None and inputs.remaining_rounds:
            average = league_average(inputs, adjustment(cal))
            state = check(average, target)
            print(f"League average {average:.1f} a player a game, last season's {target:.1f}: "
                  f"{target - average:+.1f} points {'added' if inputs.level_target is not None else '(level step off)'}")
            if state == "stop":
                print("Stopped: the league average is more than 5 points out. Nothing was written.", file=sys.stderr)
                return 1
        rows = summarise(inputs, cal.sigma, adjustment(cal), SIMULATIONS, tau=getattr(cal, "tau", 0.0))
        team_ids = read_team_ids(conn)
        version = f"{model.version}|{cal.fitted_on}"
        written = replace_season_projections(conn, season, after_round, "live", rows, team_ids, SIMULATIONS, version)
        rounds = replace_round_projections(conn, season, round_rows(inputs, adjustment(cal)), team_ids)
        benchmark = read_benchmark_averages(conn, season)
        names = read_player_names(conn)
    label = "pre-season" if after_round < 0 else f"after round {after_round}"
    print(f"{season} {label}: {written} players, {rounds} round rows, {inputs.remaining_rounds} rounds to play")
    top = rows.sort_values("expected_season_avg", ascending=False).head(10)
    for rank, r in enumerate(top.itertuples(index=False), start=1):
        print(f"  {rank:>2}. {names.get(r.player_id, r.player_id):<22} {r.team:<16} avg {r.expected_season_avg:5.1f} "
              f"({r.season_avg_p10:.0f}-{r.season_avg_p90:.0f}), games {r.expected_games_remaining:4.1f}")
    both = rows.assign(af=rows["player_id"].map(benchmark)).dropna(subset=["af", "expected_season_avg"])
    if len(both) >= 20:
        corr = both["expected_season_avg"].corr(both["af"])
        gap = (both["expected_season_avg"] - both["af"]).abs().mean()
        print(f"AFL Fantasy benchmark: {len(both)} players, correlation {corr:.3f}, mean |difference| {gap:.1f}")
    else:
        print("AFL Fantasy benchmark: not available for this season yet")
    return 0


if __name__ == "__main__":
    sys.exit(main())
