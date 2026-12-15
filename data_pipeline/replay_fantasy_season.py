"""Fit and replay the fantasy season projection.

--fit: availability model (half-life by log loss, 2013-2018 vs 2019-2021, refit 2013-2021); projections at every
as-of point of 2015-2021 with the 2012-2021 spec 1 model; age curve fitted on 2015-2018 and kept only if it beats no
adjustment on 2019-2021 by >= 2 SE; sigma from coverage. Saves data/fantasy_projection_fit.joblib.
(no flag): the one replay of 2022-2026 (REPLAY_LOOKS) with the fit settings; writes backtest rows and
data/fantasy_projection_report.json; then refits the availability model on 2013-2026 for live use
(data/fantasy_projection_live.joblib). Each mode takes a long time (tens of minutes).

Usage (from the repo root, data_pipeline venv active):
    python data_pipeline/replay_fantasy_season.py --fit
    python data_pipeline/replay_fantasy_season.py
"""
import json
import sys
from contextlib import closing
from datetime import date

import numpy as np
import pandas as pd

from db.connection import connect
from db.fantasy_lists import read_club_lists, read_dates_of_birth, read_team_ids
from db.fantasy_projections import replace_backtest_projections
from db.player_matches import read_player_matches
from fantasy.artifact import load as load_model
from fantasy.load import games_frame
from fantasy_projection.aging import IDENTITY, fit_age_curve, keep_age_curve
from fantasy_projection.availability import (AvailabilityModel, _estimator, as_of_points, club_games, design,
                                             fit_availability, player_states, training_frame)
from fantasy_projection.calibration import FIT_PATH, LIVE_PATH, Calibration, load, save
from fantasy_projection.replay import (AGE_FIT, AGE_GATE, AVAILABILITY_FIT, AVAILABILITY_VAL, FIT_SEASONS,
                                       MIN_REST_GAMES, REPLAY_SEASONS, FrozenElo, actuals, choose_sigma, metrics, naive,
                                       season_schedule)
from fantasy_projection.season import projection_inputs, summarise
from db.matches import read_matches
from elo.tuned import STAGE_A_CONFIG
from train_fantasy import HOLDOUT_MODEL_PATH, win_probabilities

REPORT_PATH = FIT_PATH.parent / "fantasy_projection_report.json"
# Times the 2022-2026 replay has been scored. A second look must be recorded here with the reason in the spec.
REPLAY_LOOKS = 1
SIMULATIONS = 2000


def _records(model, availability, games, lists, dob, seasons, elo):
    """(SeasonInputs, actuals, naive) for every as-of point of `seasons`, with as-of data only (Elo frozen at as_of)."""
    cg = club_games(games)
    out = []
    for season in seasons:
        for after_round, as_of in as_of_points(cg, season):
            schedule = season_schedule(games, season, as_of, {})
            schedule["home_win_prob"] = schedule["game_key"].map(elo.probs(as_of, schedule)).astype(float)
            inputs = projection_inputs(model, availability, games, lists, dob, season, after_round, as_of,
                                       schedule, positions={}, injured=set())
            states = player_states(games[games["date"] <= as_of], lists, dob, season, as_of, availability.half_life)
            out.append((inputs, actuals(games, season, as_of), naive(games, season, as_of, states, model.debut_mean)))
        print(f"  {season}: {len(as_of_points(cg, season))} as-of points")
    return out


def _rest_frame(records, age_curve):
    """One row per player x as-of point: age, projected rest average (chance-weighted, age-adjusted), actual."""
    parts = []
    for inputs, act, _ in records:
        p = inputs.players
        mult = age_curve.multiplier(p["age"].fillna(25.0).to_numpy())
        games = inputs.chance.sum(axis=1)
        pts = (inputs.chance * np.nan_to_num(inputs.expected)).sum(axis=1) * mult
        frame = p[["player_id", "age"]].assign(season=inputs.season, projected=np.where(games > 0, pts / games, np.nan))
        parts.append(frame.merge(act, on="player_id", how="left"))
    fr = pd.concat(parts, ignore_index=True)
    fr = fr[(fr["rest_games"] >= MIN_REST_GAMES) & fr["projected"].notna()]
    return fr.assign(actual=fr["rest_points"] / fr["rest_games"])


def fit(games, lists, dob, elo) -> int:
    model = load_model(HOLDOUT_MODEL_PATH)
    availability, avail_report = fit_availability(games, lists, dob, AVAILABILITY_FIT, AVAILABILITY_VAL)
    print(f"Availability: half-life {availability.half_life}, val log loss {avail_report['val_log_loss']}")
    records = _records(model, availability, games, lists, dob, FIT_SEASONS, elo)
    rest = _rest_frame(records, IDENTITY)
    fit_rows, gate_rows = rest[rest["season"].isin(AGE_FIT)], rest[rest["season"].isin(AGE_GATE)]
    curve = fit_age_curve(fit_rows["age"], fit_rows["projected"], fit_rows["actual"], fit_rows["rest_games"])
    keep = keep_age_curve(curve, gate_rows["age"], gate_rows["projected"], gate_rows["actual"])
    age_curve = curve if keep else IDENTITY
    print(f"Age curve b1={curve.b1:.4f} b2={curve.b2:.5f}: {'kept' if keep else 'not kept (identity)'}")
    sigma, coverage = choose_sigma([(r[0], r[1]) for r in records], age_curve)
    print(f"Sigma {sigma} (coverage by sigma {coverage})")
    save(Calibration(availability, sigma, age_curve, f"fit {date.today().isoformat()}",
                     {"availability": avail_report, "age_curve": {"b1": curve.b1, "b2": curve.b2, "kept": keep},
                      "sigma_coverage": coverage}), FIT_PATH)
    print(f"Saved {FIT_PATH.name}")
    return 0


def replay(games, lists, dob, elo, team_ids) -> int:
    model = load_model(HOLDOUT_MODEL_PATH)
    cal = load(FIT_PATH)
    records = _records(model, cal.availability, games, lists, dob, REPLAY_SEASONS, elo)
    parts = []
    for inputs, act, nv in records:
        rows = summarise(inputs, cal.sigma, cal.age_curve, SIMULATIONS)
        parts.append(rows.merge(act, on="player_id", how="left").merge(nv, on="player_id", how="left")
                     .assign(season=inputs.season, after_round=inputs.after_round))
    rows = pd.concat(parts, ignore_index=True).fillna({"rest_games": 0, "rest_points": 0.0, "season_games": 0,
                                                       "season_points": 0.0})
    report = {"replay_looks": REPLAY_LOOKS, "replayed": date.today().isoformat(), "seasons": list(REPLAY_SEASONS),
              "sigma": cal.sigma, "age_curve": vars(cal.age_curve), "fit_report": cal.report,
              "metrics": metrics(rows),
              "per_season": {int(s): metrics(g)["all"] for s, g in rows.groupby("season")}}
    REPORT_PATH.write_text(json.dumps(report, indent=2, default=float))
    version = f"fantasy-season:replay-{date.today().isoformat()}"
    with closing(connect()) as conn:
        written = replace_backtest_projections(conn, rows, team_ids, SIMULATIONS, version)
    print(json.dumps(report["metrics"], indent=2, default=float))
    print(f"Wrote {written} backtest rows and {REPORT_PATH.name}")
    # live refit keeps the fit's half-life: only the coefficients are refitted, on 2013-2026
    half_life = cal.availability.half_life
    every = training_frame(games, lists, dob, (*AVAILABILITY_FIT, *AVAILABILITY_VAL, *REPLAY_SEASONS), half_life)
    availability = AvailabilityModel(half_life, _estimator().fit(design(every), every["played"]))
    avail_report = {"half_life": half_life, "rows": len(every), "base_rate": float(every["played"].mean())}
    save(Calibration(availability, cal.sigma, cal.age_curve, f"live {date.today().isoformat()}",
                     {**cal.report, "live_availability": avail_report}), LIVE_PATH)
    print(f"Saved {LIVE_PATH.name} (availability refitted on 2013-2026)")
    return 0


def main() -> int:
    with closing(connect()) as conn:
        win = win_probabilities(conn)
        games = games_frame(read_player_matches(conn), win)
        elo = FrozenElo(read_matches(conn), STAGE_A_CONFIG)
        lists, dob, team_ids = read_club_lists(conn), read_dates_of_birth(conn), read_team_ids(conn)
    if lists.empty:
        print("No club lists: run fetch_squads.R --all and load_fantasy_lists.py first.", file=sys.stderr)
        return 1
    return fit(games, lists, dob, elo) if "--fit" in sys.argv else replay(games, lists, dob, elo, team_ids)


if __name__ == "__main__":
    sys.exit(main())
