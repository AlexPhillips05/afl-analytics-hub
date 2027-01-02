"""Honest 2022-2026 fantasy backtest: the 2012-2021 model (fantasy_holdout_model.joblib) projects every played game,
each player at the named position and status the final team showed. The season model's share, the new-player model and
the in-season step are added as in project_fantasy.py, from what was known before each round (the season replay's
inputs) or game. Replaces every backtest row and clears their wet scores: run adjust_fantasy_weather.py after it.
~5 min.

Usage (from the repo root, data_pipeline venv active; after train_fantasy.py and replay_fantasy_season.py --fit):
    python data_pipeline/seed_fantasy_backtest.py
"""
import sys
from contextlib import closing

import numpy as np
import pandas as pd

from db.brownlow import fixture_ids_by_match
from db.connection import connect
from db.fantasy import replace_backtest_estimates
from db.fantasy_lists import read_club_lists, read_dates_of_birth
from db.injuries import read_injury_reports
from db.matches import read_matches
from db.player_matches import read_player_matches
from elo.tuned import STAGE_A_CONFIG
from fantasy.artifact import load
from fantasy.estimates import BACKTEST, backtest_status, build_estimates
from fantasy.features import build_features
from fantasy.load import games_frame
from fantasy.ramp import apply_ramp, load_ramp, ramp_buckets
from fantasy.ranges import apply_ranges, load_ranges
from fantasy.training import HOLDOUT_FIRST, HOLDOUT_LAST, trainable
from fantasy_projection.availability import as_of_points, club_games
from fantasy_projection.calibration import FIT_PATH, adjustment, load as load_calibration
from fantasy_projection.live import read_new_player_data
from fantasy_projection.new_players import project
from fantasy_projection.past_next_game import (career_games, in_season_multipliers, new_multipliers,
                                               season_multipliers)
from fantasy_projection.replay import FrozenElo
from fantasy_projection.season_model import next_game_shift
from replay_fantasy_season import _records
from train_fantasy import HOLDOUT_MODEL_PATH, win_probabilities

DRAWS = 2000


def season_shifts(conn, model, cal, games, lists, dob, seasons, ramp, new_data) -> dict:
    """season -> [(as-of date, player_id -> points the season model adds to his next game)], after every round."""
    new = (new_data, cal.new_players) if new_data is not None else None
    records = _records(model, cal.availability, games, lists, dob, seasons,
                       FrozenElo(read_matches(conn), STAGE_A_CONFIG), read_injury_reports(conn), cal.injury_table, ramp,
                       getattr(cal, "level", False), getattr(cal, "low_minutes", False), True, new)
    cg = club_games(games)
    days = {(s, after): day for s in seasons for after, day in as_of_points(cg, s)}
    out = {s: [] for s in seasons}
    for inputs, _, _ in records:
        day = days[inputs.season, inputs.after_round]
        out[inputs.season].append((day, next_game_shift(inputs.players, adjustment(cal), inputs.season)))
    return {s: sorted(points, key=lambda p: p[0]) for s, points in out.items()}


def main() -> int:
    model, cal = load(HOLDOUT_MODEL_PATH), load_calibration(FIT_PATH)
    with closing(connect()) as conn:
        games = games_frame(read_player_matches(conn), win_probabilities(conn))
        f = build_features(games, model.settings)
        fixture_ids = fixture_ids_by_match(conn)
        rows = f[trainable(f) & f["season"].between(HOLDOUT_FIRST, HOLDOUT_LAST)
                 & f["game_key"].isin(set(fixture_ids))]
        rows = rows.assign(fixture_id=rows["game_key"].map(fixture_ids),
                           status=rows["position"].map(backtest_status))
        preds = model.predict(rows, n_draws=DRAWS)
        ramp = load_ramp()
        preds = apply_ramp(preds, ramp.multipliers(ramp_buckets(f).loc[rows.index]))
        plain = preds["expected_score"]
        seasons = tuple(range(HOLDOUT_FIRST, HOLDOUT_LAST + 1))
        lists, dob = read_club_lists(conn), read_dates_of_birth(conn)
        blended = getattr(cal, "season_model", False)
        new_next = getattr(cal, "new_players_next", False)
        new_data = read_new_player_data(conn, games, lists, dob) if new_next else None
        if blended:
            shifts = season_shifts(conn, model, cal, games, lists, dob, seasons, ramp, new_data)
            preds = apply_ramp(preds, season_multipliers(preds["expected_score"], rows, shifts))
        if new_next:
            counted = rows.assign(career_games=career_games(games[["player_id", "game_key", "date", "played"]])
                                  .set_axis(pd.MultiIndex.from_frame(games[["game_key", "player_id"]]))
                                  .reindex(pd.MultiIndex.from_frame(rows[["game_key", "player_id"]])).to_numpy())
            averages = {s: project(new_data, s, cal.new_players).rows["average"] for s in seasons}
            if any(a.empty for a in averages.values()):
                raise ValueError("The new-player model is on but has nothing to go on: run fetch_drafts.R and "
                                 "load_drafts.py before this.")
            preds = apply_ramp(preds, new_multipliers(preds["expected_score"], counted, averages,
                                                      cal.new_players.k_average))
        in_season = getattr(cal, "in_season_next", None)
        if in_season is not None:
            preds = apply_ramp(preds, in_season_multipliers(preds["expected_score"], rows, games, in_season))
        ranges = load_ranges()
        if ranges is None:
            print("No range fit (data/fantasy_ranges.joblib): run fit_fantasy_ranges.py; using the simulated ranges.",
                  file=sys.stderr)
        else:
            preds = apply_ranges(preds, ranges)
        version = (model.version + ("+ramp" if ramp.adopted else "") + ("+season" if blended else "")
                   + ("+new" if new_next else "") + ("+in-season" if in_season is not None else "")
                   + ("+ranges" if ranges is not None and ranges.adopted else ""))
        written = replace_backtest_estimates(conn, build_estimates(rows, preds, BACKTEST, version))
    err = np.abs(preds["expected_score"] - rows["fantasy_points"])
    before = np.abs(plain - rows["fantasy_points"])
    print(f"Wrote {written} backtest rows ({version})")
    actual = rows["fantasy_points"]
    inside = (actual >= preds["p10"]) & (actual <= preds["p90"])
    for season, e in err.groupby(rows["season"]):
        print(f"  {season}: MAE {e.mean():.2f} ({before[e.index].mean():.2f} without the steps after the "
              f"ramp-up), 10-90% coverage {inside[e.index].mean():.1%} "
              f"over {len(e)} player games")
    return 0


if __name__ == "__main__":
    sys.exit(main())
