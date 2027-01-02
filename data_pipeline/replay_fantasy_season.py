"""Fit and replay the fantasy season projection.

--fit: availability model (spec 4 "v2" terms; half-life by log loss, 2013-2018 vs 2019-2021, refit 2013-2021); the
injury-list table (fit on 2020-2023 snapshots, tested once on 2024-2026: INJURY_LOOKS); projections at every as-of
point of 2015-2021 with the 2012-2021 spec 1 model and the injury list; age curve fitted on 2015-2018 and kept only if
it beats no adjustment on 2019-2021 by >= 2 SE; sigma from average coverage, then the availability offset tau from
total coverage, then sigma again with tau fixed. A between-season correction kept by fit_fantasy_between.py is used
on top of the age curve. Saves data/fantasy_projection_fit.joblib.
(no flag): the one replay of 2022-2026 (REPLAY_LOOKS) with the fit settings; writes backtest rows and
data/fantasy_projection_report.json; then refits the availability model on 2013-2026 for live use
and the injury table on every snapshot (data/fantasy_projection_live.joblib). Each mode takes a long time (tens of
minutes).
--rows: the same replay, writing only the backtest rows: the report and the live model file stay as they are. For
releases, so live gets the model file that was checked locally.
--final: only each replay season's point after its last home-and-away round (the season as it finished: actual
averages and totals, nothing left to project), replacing those backtest rows; the replay also writes them. Seconds.

Usage (from the repo root, data_pipeline venv active):
    python data_pipeline/replay_fantasy_season.py --fit
    python data_pipeline/replay_fantasy_season.py
    python data_pipeline/replay_fantasy_season.py --rows
    python data_pipeline/replay_fantasy_season.py --final
"""
import json
import sys
from contextlib import closing
from datetime import date

import pandas as pd
from joblib import Parallel, delayed

from db.connection import connect
from db.fantasy_lists import read_club_lists, read_dates_of_birth, read_team_ids
from db.fantasy_projections import replace_backtest_projections, replace_season_projections
from db.injuries import read_injury_reports
from db.player_matches import read_player_matches
from fantasy.artifact import load as load_model
from fantasy.load import games_frame
from fantasy.ramp import load_ramp
from fantasy_projection.aging import IDENTITY, fit_age_curve, keep_age_curve
from fantasy_projection.availability import (AvailabilityModel, _estimator, as_of_points, club_games, design,
                                             final_point, fit_availability, player_states, training_frame)
from fantasy_projection.calibration import (FIT_PATH, LIVE_PATH, Calibration, adjustment, load, load_between,
                                            save, with_in_season)
from fantasy_projection.injury_effect import MAX_H, evaluate, fit_table, injury_input, table_rows
from fantasy_projection.replay import (AGE_FIT, AGE_GATE, AVAILABILITY_FIT, AVAILABILITY_VAL, FIT_SEASONS,
                                       REPLAY_SEASONS, FrozenElo, actuals, chance_100_check, choose_sigma, choose_tau,
                                       metrics, naive, preseason_breakdown, rest_frame, season_schedule)
from fantasy_projection.live import read_new_player_data
from fantasy_projection.new_players import NewPlayerBlend, project
from fantasy_projection.season import projection_inputs, summarise
from fantasy_projection.season_model import SeasonBlend, season_averages
from db.matches import read_matches
from elo.tuned import STAGE_A_CONFIG
from train_fantasy import HOLDOUT_MODEL_PATH, win_probabilities

REPORT_PATH = FIT_PATH.parent / "fantasy_projection_report.json"
# Times the 2022-2026 replay has been scored. A second look must be recorded here with the reason in the spec.
# Look 2 (spec 4, 2026-12-16): availability fixes (pre-season terms, injury list, availability offset tau).
# Look 3 (spec 5, 2026-12-22): return ramp-up; age curve refitted (the development adjustment was fitted, failed its
# gate and is not used); tau 2.0 -> 2.5.
# The replay rows were also examined on 2026-12-22 for the spec 5 diagnosis.
# Look 4 (2026-12-28): the per-game model retrained with teammate absences (neutral in this projection).
# Look 5 (2026-12-30 spec): chance of playing v4 (chances add up to the players a club fields); chance of 100+. The
# league level and half-weight low-minutes games failed their own tests and are off.
# Look 6 (2026-12-31 spec): the season model blended in.
# Look 7 (2027-01-01 Classic spec, Part A): the new-player model, after its own test (data/fantasy_new_players.json).
# Look 8 (2027-01-02 spec): averages follow this season's scores (in_season.py) and a new player who has just been picked
# keeps his own chance, after their own tests (data/fantasy_in_season.json, data/fantasy_new_players_picked.json).
REPLAY_LOOKS = 8
SIMULATIONS = 2000
TERMS, FILL = "v4", True      # chance of playing: fit_fantasy_availability.py's choice
JOBS = 4                      # seasons at once (each holds a copy of the games)
INJURY_FIT = tuple(range(2020, 2024))
INJURY_TEST = tuple(range(2024, 2027))
INJURY_LOOKS = 1          # times the injury table's 2024-2026 test has been scored


def _records(model, availability, games, lists, dob, seasons, elo, reports=None, table=None, ramp=None,
             level=False, low_minutes=False, season_model=False, new_players=None):
    """_season_records for each of `seasons`, JOBS at a time, in order."""
    args = (elo, reports, table, ramp, level, low_minutes, season_model, new_players)
    if len(seasons) == 1:
        return _season_records(model, availability, games, lists, dob, seasons, *args)
    done = Parallel(n_jobs=JOBS)(delayed(_season_records)(model, availability, games, lists, dob, (s,), *args)
                                 for s in seasons)
    return [record for season in done for record in season]


def _season_records(model, availability, games, lists, dob, seasons, elo, reports, table, ramp, level, low_minutes,
                    season_model=False, new_players=None, preseason_only: bool = False):
    """(SeasonInputs, actuals, naive) for every as-of point of `seasons`, with as-of data only (Elo frozen at as_of;
    the injury list as it stood: the latest snapshot on or before as_of, if fresh). `new_players`: (NewPlayerData,
    Settings), or None. `preseason_only`: only each season's pre-season point."""
    cg = club_games(games)
    out = []
    for season in seasons:
        averages = season_averages(games, lists, dob, season) if season_model else None
        new = project(new_players[0], season, new_players[1]) if new_players else None
        if new is not None and new.rows.empty:
            raise ValueError(f"The new-player model is on but projects no one for {season}: load its data "
                             "(fetch_drafts.R, load_drafts.py) before running this.")
        missing = [g for g in ("form", "practice") if new_players and g in new_players[1].groups
                   and getattr(new_players[0], g).empty]
        if missing:
            raise ValueError(f"The new-player model uses {' and '.join(missing)} but none is loaded: run "
                             "fetch_other_competitions.R --all before this.")
        points = as_of_points(cg, season)
        if preseason_only:
            points = points[:1]
        for after_round, as_of in points:
            schedule = season_schedule(games, season, as_of, {})
            schedule["home_win_prob"] = schedule["game_key"].map(elo.probs(as_of, schedule)).astype(float)
            injuries = None if reports is None else injury_input(reports, as_of, season, table)
            inputs = projection_inputs(model, availability, games, lists, dob, season, after_round, as_of,
                                       schedule, positions={}, injuries=injuries, ramp=ramp, level=level,
                                       low_minutes=low_minutes, season_model=averages, new_players=new)
            states = player_states(games[games["date"] <= as_of], lists, dob, season, as_of, availability.half_life)
            out.append((inputs, actuals(games, season, as_of), naive(games, season, as_of, states, model.debut_mean)))
        print(f"  {season}: {len(points)} as-of points")
    return out


def _final_rows(model, cal, games, lists, dob, seasons) -> pd.DataFrame:
    """Season rows after each season's last home-and-away round (actual averages and totals; no games left), with
    season and after_round. Not scored: there is nothing left to project."""
    cg = club_games(games)
    parts = []
    for season in seasons:
        after_round, as_of = final_point(cg, season)
        inputs = projection_inputs(model, cal.availability, games, lists, dob, season, after_round, as_of,
                                   season_schedule(games, season, as_of, {}), positions={}, injuries=None)
        parts.append(summarise(inputs, cal.sigma, adjustment(cal), SIMULATIONS, tau=getattr(cal, "tau", 0.0))
                     .assign(season=season, after_round=after_round))
    return pd.concat(parts, ignore_index=True)


def final(games, lists, dob, team_ids) -> int:
    model, cal = load_model(HOLDOUT_MODEL_PATH), load(FIT_PATH)
    rows = _final_rows(model, cal, games, lists, dob, REPLAY_SEASONS)
    version = f"fantasy-season:final-{date.today().isoformat()}"
    with closing(connect()) as conn:
        for (season, after_round), g in rows.groupby(["season", "after_round"]):
            written = replace_season_projections(conn, int(season), int(after_round), "backtest",
                                                 g.drop(columns=["season", "after_round"]), team_ids, SIMULATIONS,
                                                 version)
            print(f"  {season} after round {after_round}: {written} rows")
    return 0


def _injury_frame(reports, games, lists, dob, availability) -> pd.DataFrame:
    """table_rows for every snapshot, with `base`: the chance-of-playing model's chance for that game as of the
    snapshot's date, without the list."""
    cg = club_games(games)
    played = set(zip(games["game_key"], games["player_id"]))
    rows = table_rows(reports, cg, played)
    parts = []
    for (season, day), snap in reports.groupby(["season", "updated_date"]):
        st = player_states(games[games["date"] <= day], lists, dob, int(season), day, availability.half_life)
        st = st[st["player_id"].isin(snap["player_id"])]
        ahead = cg[(cg["season"] == season) & (cg["date"] > day)].copy()
        ahead["h"] = ahead.groupby("team").cumcount() + 1
        fr = st.merge(ahead[ahead["h"] <= MAX_H][["team", "game_key", "h"]], on="team")
        if len(fr):
            parts.append(fr[["player_id", "game_key"]].assign(base=availability.chances(fr), updated_date=day))
    base = pd.concat(parts, ignore_index=True)
    return rows.merge(base, on=["updated_date", "player_id", "game_key"], how="inner")


def fit(games, lists, dob, elo, reports, new_data=None) -> int:
    model = load_model(HOLDOUT_MODEL_PATH)
    old = load(FIT_PATH) if FIT_PATH.exists() else None      # a re-fit keeps the adopted steps
    level, low_minutes = getattr(old, "level", False), getattr(old, "low_minutes", False)
    season_model = getattr(old, "season_model", False)
    new = getattr(old, "new_players", None)
    in_season = getattr(old, "in_season", None)
    availability, avail_report = fit_availability(games, lists, dob, AVAILABILITY_FIT, AVAILABILITY_VAL, TERMS)
    availability.fill = FILL
    print(f"Availability ({TERMS}): half-life {availability.half_life}, val log loss {avail_report['val_log_loss']}")
    rows = _injury_frame(reports, games, lists, dob, availability)
    table = fit_table(rows[rows["season"].isin(INJURY_FIT)])
    injury_test = evaluate(rows[rows["season"].isin(INJURY_TEST)], table)
    print(f"Injury table (fit {INJURY_FIT[0]}-{INJURY_FIT[-1]}): {table.rates}")
    print(f"Injury test {INJURY_TEST[0]}-{INJURY_TEST[-1]} (look {INJURY_LOOKS}): "
          f"{json.dumps({k: v for k, v in injury_test.items() if k != 'buckets'}, default=float)}")
    for b in injury_test.get("buckets", []):
        print(f"    {b}")
    ramp = load_ramp()
    print(f"Ramp-up: {'adopted ' + str(ramp.factors) if ramp.adopted else 'none (fit_fantasy_ramp.py not run or not adopted)'}")
    records = _records(model, availability, games, lists, dob, FIT_SEASONS, elo, reports, table, ramp, level,
                       low_minutes, season_model, (new_data, new) if new else None)
    rest = rest_frame(records)
    fit_rows, gate_rows = rest[rest["season"].isin(AGE_FIT)], rest[rest["season"].isin(AGE_GATE)]
    curve = fit_age_curve(fit_rows["age"], fit_rows["projected"], fit_rows["actual"], fit_rows["rest_games"])
    keep = keep_age_curve(curve, gate_rows["age"], gate_rows["projected"], gate_rows["actual"])
    age_curve = curve if keep else IDENTITY
    print(f"Age curve b1={curve.b1:.4f} b2={curve.b2:.5f}: {'kept' if keep else 'not kept (identity)'}")
    between = load_between("replay", age_curve)
    print(f"Between-season correction: {between.parts if between else 'none'}")
    adjust = SeasonBlend(between or age_curve) if season_model else between or age_curve
    if new:                                          # sigma and tau are chosen with everything the replay will use
        adjust = NewPlayerBlend(adjust, new.k_average)
    adjust = with_in_season(adjust, in_season)
    pairs = [(r[0], r[1]) for r in records]
    sigma0, coverage0 = choose_sigma(pairs, adjust)
    print(f"Sigma (tau 0) {sigma0} (average coverage by sigma {coverage0})")
    tau, tau_coverage = choose_tau(pairs, adjust, sigma0)
    print(f"Tau {tau} (total coverage by tau {tau_coverage})")
    sigma, coverage = choose_sigma(pairs, adjust, tau=tau)
    print(f"Sigma (tau {tau}) {sigma} (average coverage by sigma {coverage})")
    save(Calibration(availability, sigma, age_curve, f"fit {date.today().isoformat()}",
                     {"availability": avail_report, "age_curve": {"b1": curve.b1, "b2": curve.b2, "kept": keep},
                      "between": list(between.parts) if between else None,
                      "ramp": {"adopted": ramp.adopted, "factors": ramp.factors},
                      "sigma_coverage_tau0": coverage0, "tau_coverage": tau_coverage, "sigma_coverage": coverage,
                      "injury_table": {"rates": table.rates, "counts": table.counts,
                                       "fit": list(INJURY_FIT), "test": list(INJURY_TEST), "looks": INJURY_LOOKS,
                                       "test_result": injury_test}},
                     tau=tau, injury_table=table, between=between, level=level, low_minutes=low_minutes,
                     season_model=season_model, new_players=new,
                     new_players_next=getattr(old, "new_players_next", False), in_season=in_season,
                     in_season_next=getattr(old, "in_season_next", None),
                     next_weight=getattr(old, "next_weight", 0.0),
                     after_sheet=getattr(old, "after_sheet", False)), FIT_PATH)
    print(f"Saved {FIT_PATH.name}")
    return 0


def replay(games, lists, dob, elo, team_ids, reports, rows_only: bool = False, new_data=None) -> int:
    model = load_model(HOLDOUT_MODEL_PATH)
    cal = load(FIT_PATH)
    level, low_minutes = getattr(cal, "level", False), getattr(cal, "low_minutes", False)
    season_model = getattr(cal, "season_model", False)
    new = getattr(cal, "new_players", None)
    ramp = load_ramp()
    records = _records(model, cal.availability, games, lists, dob, REPLAY_SEASONS, elo, reports, cal.injury_table,
                       ramp, level, low_minutes, season_model, (new_data, new) if new else None)
    parts = []
    for inputs, act, nv in records:
        rows = summarise(inputs, cal.sigma, adjustment(cal), SIMULATIONS, tau=cal.tau)
        parts.append(rows.merge(act, on="player_id", how="left").merge(nv, on="player_id", how="left")
                     .assign(season=inputs.season, after_round=inputs.after_round,
                             age=inputs.players["age"].to_numpy(),
                             established=inputs.players["established"].to_numpy()))
    rows = pd.concat(parts, ignore_index=True).fillna({"rest_games": 0, "rest_points": 0.0, "season_games": 0,
                                                       "season_points": 0.0})
    report = {"replay_looks": REPLAY_LOOKS, "replayed": date.today().isoformat(), "seasons": list(REPLAY_SEASONS),
              "sigma": cal.sigma, "tau": cal.tau, "age_curve": vars(cal.age_curve), "fit_report": cal.report,
              "development_adopted": getattr(cal, "development", None) is not None,
              "ramp": {"adopted": ramp.adopted, "factors": ramp.factors},
              "preseason_breakdown": preseason_breakdown(rows),
              "between": list(cal.between.parts) if getattr(cal, "between", None) else None,
              "level": level, "low_minutes": low_minutes, "season_model": season_model,
              "new_players": vars(new) if new else None, "chance_100": chance_100_check(rows),
              "in_season": vars(cal.in_season) if getattr(cal, "in_season", None) else None,
              "metrics": metrics(rows),
              "per_season": {int(s): metrics(g)["all"] for s, g in rows.groupby("season")}}
    if not rows_only:
        REPORT_PATH.write_text(json.dumps(report, indent=2, default=float))
    version = f"fantasy-season:replay-{date.today().isoformat()}"
    # The season as it finished (after its last round) is stored too, for the page; it isn't scored.
    stored = pd.concat([rows, _final_rows(model, cal, games, lists, dob, REPLAY_SEASONS)], ignore_index=True)
    with closing(connect()) as conn:
        written = replace_backtest_projections(conn, stored, team_ids, SIMULATIONS, version)
    print(json.dumps({"chance_100": report["chance_100"], **report["metrics"]}, indent=2, default=float))
    print(f"Wrote {written} backtest rows" + ("" if rows_only else f" and {REPORT_PATH.name}"))
    if rows_only:
        return 0
    # live refit keeps the fit's half-life and terms: only the coefficients are refitted, on 2013-2026; the injury
    # table is refitted on every snapshot
    half_life, terms = cal.availability.half_life, getattr(cal.availability, "terms", "v1")
    every = training_frame(games, lists, dob, (*AVAILABILITY_FIT, *AVAILABILITY_VAL, *REPLAY_SEASONS), half_life)
    availability = AvailabilityModel(half_life, _estimator().fit(design(every, terms), every["played"]), terms,
                                     getattr(cal.availability, "fill", False))
    avail_report = {"half_life": half_life, "terms": terms, "rows": len(every),
                    "base_rate": float(every["played"].mean())}
    table = fit_table(_injury_frame(reports, games, lists, dob, availability))
    save(Calibration(availability, cal.sigma, cal.age_curve, f"live {date.today().isoformat()}",
                     {**cal.report, "live_availability": avail_report,
                      "live_injury_table": {"rates": table.rates, "counts": table.counts}},
                     tau=cal.tau, injury_table=table, development=getattr(cal, "development", None),
                     between=load_between("live", cal.age_curve), level=level, low_minutes=low_minutes,
                     season_model=season_model, new_players=new,
                     new_players_next=getattr(cal, "new_players_next", False),
                     in_season=getattr(cal, "in_season", None), in_season_next=getattr(cal, "in_season_next", None),
                     next_weight=getattr(cal, "next_weight", 0.0),
                     after_sheet=getattr(cal, "after_sheet", False)), LIVE_PATH)
    print(f"Saved {LIVE_PATH.name} (availability refitted on 2013-2026, injury table on every snapshot)")
    return 0


def main() -> int:
    with closing(connect()) as conn:
        win = win_probabilities(conn)
        games = games_frame(read_player_matches(conn), win)
        elo = FrozenElo(read_matches(conn), STAGE_A_CONFIG)
        lists, dob, team_ids = read_club_lists(conn), read_dates_of_birth(conn), read_team_ids(conn)
        reports = read_injury_reports(conn)
    if lists.empty:
        print("No club lists: run fetch_squads.R --all and load_fantasy_lists.py first.", file=sys.stderr)
        return 1
    if "--final" in sys.argv:
        return final(games, lists, dob, team_ids)
    # The new-player model's tables are read only when the saved fit has it on (--final never uses it).
    new_data = None
    if FIT_PATH.exists() and getattr(load(FIT_PATH), "new_players", None):
        with closing(connect()) as conn:
            new_data = read_new_player_data(conn, games, lists, dob)
    if "--fit" in sys.argv:
        return fit(games, lists, dob, elo, reports, new_data)
    return replay(games, lists, dob, elo, team_ids, reports, rows_only="--rows" in sys.argv, new_data=new_data)


if __name__ == "__main__":
    sys.exit(main())
