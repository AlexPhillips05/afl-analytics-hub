"""Live fantasy season projection for the latest fixtured season (source "live"): after the last completed round
(-1 pre-season). Replaces that round's season rows and every live round row of the season; prints the top 10.
Also prices AFL Fantasy Classic from the same simulated games (breakevens and projected prices), once the season has
prices.

Usage (from the repo root, data_pipeline venv active; run by update_round.sh after load_fantasy_lists.py):
    python data_pipeline/project_fantasy_season.py
"""
import sys
from contextlib import closing
from datetime import datetime, timezone

import pandas as pd

from db.connection import connect
from db.fantasy_lists import (latest_fixtured_season, read_benchmark_averages, read_club_lists, read_player_names,
                              read_team_ids)
from db.fantasy_projections import replace_round_projections, replace_season_projections
from db.player_matches import read_player_matches
from fantasy.artifact import load as load_model
from fantasy.load import games_frame
from fantasy.ramp import RAMP_PATH, load_ramp
from fantasy_classic.live import project_classic
from fantasy_classic.project import KEEP
from fantasy_projection.calibration import LIVE_PATH, adjustment, load
from fantasy_projection.level import check, target_average
from fantasy_projection.live import live_inputs, new_player_projection
from fantasy_projection.season import league_average, round_rows, season_rows, simulated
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
        if not (read_club_lists(conn)["season"] == season).any():
            print(f"No {season} club lists: run fetch_squads.R and load_fantasy_lists.py.", file=sys.stderr)
            return 1
        games = games_frame(read_player_matches(conn), {})
        today = datetime.now(timezone.utc).date()
        ramp = load_ramp()
        if not RAMP_PATH.exists():
            print("No ramp-up fit (data/fantasy_ramp.joblib): run fit_fantasy_ramp.py; projecting without it.",
                  file=sys.stderr)
        inputs = live_inputs(conn, model, cal, games, season, today, ramp,
                             new_player_projection(conn, cal, games, season))
        after_round = inputs.after_round
        target = target_average(games[games["date"] <= pd.Timestamp(today)], season)
        if target is not None and inputs.remaining_rounds:
            average = league_average(inputs, adjustment(cal))
            state = check(average, target)
            print(f"League average {average:.1f} a player a game, last season's {target:.1f}: "
                  f"{target - average:+.1f} points {'added' if inputs.level_target is not None else '(level step off)'}")
            if state == "stop":
                print("Stopped: the league average is more than 5 points out. Nothing was written.", file=sys.stderr)
                return 1
        sim = simulated(inputs, cal.sigma, adjustment(cal), SIMULATIONS, tau=getattr(cal, "tau", 0.0), keep=KEEP)
        rows = season_rows(inputs, sim)
        team_ids = read_team_ids(conn)
        version = f"{model.version}|{cal.fitted_on}"
        written = replace_season_projections(conn, season, after_round, "live", rows, team_ids, SIMULATIONS, version)
        rounds = replace_round_projections(conn, season, round_rows(inputs, adjustment(cal)), team_ids)
        classic = project_classic(conn, inputs, sim, games)
        benchmark = read_benchmark_averages(conn, season)
        names = read_player_names(conn)
    label = "pre-season" if after_round < 0 else f"after round {after_round}"
    print(f"{season} {label}: {written} players, {rounds} round rows, {inputs.remaining_rounds} rounds to play")
    print(classic)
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
