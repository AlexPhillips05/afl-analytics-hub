"""Fit the Brownlow projection's settings (2015, 2017-2019, 2021) or replay 2022-2026 round by round and report.

  python data_pipeline/replay_brownlow.py --fit   # grid search on FIT_SEASONS (writes nothing; copy the result into
                                                  # brownlow_projection/calibration.py) ~20 min
  python data_pipeline/replay_brownlow.py --fit-sigma  # grid search on the per-player offset SD (half-life and
                                                  # shrink stay at SETTINGS); same walk-forward estimates
  python data_pipeline/replay_brownlow.py         # replay 2022-2026 with SETTINGS: backtest rows + report ~10 min

Essendon 2016 and COVID 2020 are left out of the fit, as everywhere in this project (their walk-forward estimates
are still built: they are priors for 2017 and 2021). Estimates for 2014-2021 are built walk-forward (each season
from a model fitted on 2012..season-1, with the holdout model's features, penalty and temperature), so the fit never
sees 2022-2026. 2022-2026 use the stored backtest estimates (run seed_brownlow_backtest.py first).
"""
import json
import sys
from contextlib import closing
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from brownlow.artifact import BrownlowModel, load
from brownlow.evaluate import probability_frame
from brownlow.features import build_features, model_rows, training_rows
from brownlow.training import DEV_FIRST, HOLDOUT_FIRST, HOLDOUT_LAST, VALIDATION_SEASONS, fit
from brownlow_projection.calibration import SETTINGS
from brownlow_projection.eligibility import INELIGIBLE, blocked, resolve
from brownlow_projection.replay import (actual_results, by_stage, club_run_home, fit_settings, fit_sigma, log_loss,
                                        naive_projection, reliability, replay_season, seed_for, stage_of,
                                        top3_outcomes, total_errors, winner_log_loss)
from brownlow_projection.run import SIMULATIONS
from brownlow_projection.season import APPEARANCE_COLUMNS, SeasonData, as_of_round
from brownlow_projection.simulate import keep_rows
from db.brownlow_projections import (BACKTEST, read_actual_votes, read_appearances, read_backtest_win_probs,
                                     read_estimates, read_model_version, replace_backtest)
from db.connection import connect
from db.player_matches import read_player_matches
from db.reference import sync_reference_data
from train_brownlow import DATA_DIR, HOLDOUT_MODEL_PATH

REPORT_PATH = DATA_DIR / "brownlow_projection_report.json"
FIT_FIRST, FIT_LAST = VALIDATION_SEASONS[0], VALIDATION_SEASONS[-1]
# Essendon 2016 (doping) and COVID 2020 are excluded from parameter optimisation, as everywhere in this project.
FIT_SEASONS = tuple(s for s in range(FIT_FIRST, FIT_LAST + 1) if s not in (2016, 2020))
# Times the 2022-2026 projection replay has been looked at. Re-running it after a retrain only refreshes the stored
# rows; raise this only when a replay result changes a decision.
# 1: first replay failed the gate (overconfident); 2: with the per-player offset (2026-12-12)
# 3: the offset skipped estimated games (2026-12-13); 4: offset on every game, played games debiased (2026-12-13)
PROJECTION_HOLDOUT_LOOKS = 4


def walk_forward_estimates(features: pd.DataFrame, model: BrownlowModel, season: int) -> pd.DataFrame:
    train = features[training_rows(features) & features["season"].between(DEV_FIRST, season - 1)]
    estimator = fit(model.kind, model.alpha, train, model.feature_names)
    wf = BrownlowModel(model.kind, estimator, model.feature_names, model.alpha, (DEV_FIRST, season - 1),
                       "walk-forward", model.temperature)
    rows = features[model_rows(features) & (features["season"] == season)]
    return probability_frame(rows, wf.predict(rows))[["match_id", "player_id", "p3", "p2", "p1", "expected_votes"]]


def season_data(apps: pd.DataFrame, season: int, estimates: pd.DataFrame, prev_estimates: pd.DataFrame) -> SeasonData:
    return SeasonData(season, apps.loc[apps["season"] == season, APPEARANCE_COLUMNS], estimates, [],
                      apps.loc[apps["season"] == season - 1, APPEARANCE_COLUMNS], prev_estimates)


def votes_by_season(conn, first: int, last: int) -> dict[int, pd.Series]:
    votes = read_actual_votes(conn, first, last)
    return {int(s): g.set_index("player_id")["votes"] for s, g in votes.groupby("season")}


def run_fit(conn, model: BrownlowModel, sigma_only: bool = False) -> int:
    features = build_features(read_player_matches(conn))
    apps = read_appearances(conn, FIT_FIRST - 1, FIT_LAST)
    estimates = {}
    for season in range(FIT_FIRST - 1, FIT_LAST + 1):
        print(f"Walk-forward estimates {season}...", flush=True)
        estimates[season] = walk_forward_estimates(features, model, season)
    datas = [season_data(apps, s, estimates[s], estimates[s - 1]) for s in FIT_SEASONS]
    votes = votes_by_season(conn, FIT_FIRST, FIT_LAST)
    if sigma_only:
        best, grid = fit_sigma(datas, votes, SETTINGS)
        print(grid.sort_values("top3_log_loss").to_string(index=False))
        print(f"Best: SIGMA = {best.sigma}")
        print("Copy this into data_pipeline/brownlow_projection/calibration.py with its provenance.")
        return 0
    best, grid = fit_settings(datas, votes)
    print(grid.sort_values("top3_log_loss").to_string(index=False))
    print(f"Best: HALF_LIFE = {best.half_life}, SHRINK = {best.shrink}, NO_HISTORY = {best.no_history:.4f}")
    print("Copy these into data_pipeline/brownlow_projection/calibration.py with their provenance.")
    return 0


def run_replay(conn, model: BrownlowModel) -> int:
    apps = read_appearances(conn, HOLDOUT_FIRST - 1, HOLDOUT_LAST)
    stored = {s: read_estimates(conn, s, BACKTEST) for s in range(HOLDOUT_FIRST, HOLDOUT_LAST + 1)}
    empty = [s for s, e in stored.items() if e.empty]
    if empty:
        print(f"No backtest estimates for {empty}: run seed_brownlow_backtest.py first.", file=sys.stderr)
        return 1
    features = build_features(read_player_matches(conn))
    prev = {HOLDOUT_FIRST - 1: walk_forward_estimates(features, model, HOLDOUT_FIRST - 1), **stored}
    ineligible = resolve([e for e in INELIGIBLE if HOLDOUT_FIRST <= e.season <= HOLDOUT_LAST],
                         apps[apps["season"] >= HOLDOUT_FIRST])
    votes = votes_by_season(conn, HOLDOUT_FIRST, HOLDOUT_LAST)
    win_probs = read_backtest_win_probs(conn, HOLDOUT_FIRST, HOLDOUT_LAST)

    tables, winners_by_round, errors = [], [], []
    p_sim, y_sim, p_naive, y_naive = [], [], [], []
    for season in range(HOLDOUT_FIRST, HOLDOUT_LAST + 1):
        data = season_data(apps, season, stored[season], prev[season - 1])
        banned = ineligible.get(season, {})      # player id -> round the ban came from
        winners, top3 = actual_results(votes[season], set(banned))    # the real count excluded them all
        print(f"Replaying {season}...", flush=True)
        for round_, table in replay_season(data, SETTINGS, banned, SIMULATIONS).items():
            data_r = as_of_round(data, round_)
            naive = naive_projection(data_r, blocked(banned, round_), SIMULATIONS, seed_for(season, round_))
            tables.append((season, round_, keep_rows(table)))
            winners_by_round.append({"season": season, "round": round_,
                                     "winner_p_win": float(table.set_index("player_id")["p_win"]
                                                           .reindex(sorted(winners)).fillna(0).sum()),
                                     "sim": winner_log_loss(table, winners), "naive": winner_log_loss(naive, winners)})
            # Both methods are scored on the naive table's players; top-3 players in neither count as p = 0.
            on_naive = table[table["player_id"].isin(naive["player_id"])]
            for p_list, y_list, t in ((p_sim, y_sim, on_naive), (p_naive, y_naive, naive)):
                p, y = top3_outcomes(t, top3)
                p_list.append(p)
                y_list.append(y)
            err = total_errors(table, votes[season])
            err["season"], err["round"], err["stage"] = season, round_, stage_of(round_)
            err["run_home"] = err["team"].map(club_run_home(data_r.unplayed, win_probs))
            errors.append(err)

    rounds = pd.DataFrame(winners_by_round)
    p_sim, y_sim = np.concatenate(p_sim), np.concatenate(y_sim)
    p_naive, y_naive = np.concatenate(p_naive), np.concatenate(y_naive)
    errors = pd.concat(errors, ignore_index=True)
    sim_winner, naive_winner = rounds["sim"].mean(), rounds["naive"].mean()
    sim_top3, naive_top3 = log_loss(p_sim, y_sim), log_loss(p_naive, y_naive)
    stages = by_stage(errors)
    inside_all = float(errors["inside"].mean())
    rel_sim, rel_naive = reliability(p_sim, y_sim), reliability(p_naive, y_naive)
    with_run_home = errors.dropna(subset=["run_home"])
    difficulty = float(np.corrcoef(with_run_home["error"], with_run_home["run_home"])[0, 1])
    passes = bool(sim_winner < naive_winner and sim_top3 < naive_top3)

    print("\nActual winner's chance after each round:")
    for season, g in rounds.groupby("season"):
        print(f"  {season}: " + " ".join(f"{p:.0%}" for p in g["winner_p_win"]))
    print(f"Winner log loss (mean over rounds): simulation {sim_winner:.4f}, naive {naive_winner:.4f}")
    print(f"Top-3 log loss: simulation {sim_top3:.5f}, naive {naive_top3:.5f}")
    print("Top-3 reliability (simulation):\n" + rel_sim.to_string())
    print("Top-3 reliability (naive):\n" + rel_naive.to_string())
    print("Totals, top 30 by expected total:\n" + stages.to_string())
    print(f"Actual totals inside low-high: {inside_all:.1%}")
    print(f"Fixture difficulty: corr(error, club's remaining win chance) = {difficulty:+.3f}")
    verdict = ("PASS: the simulation beats the naive benchmark on both" if passes
               else "FAIL: revisit before relying on the API")
    print(f"Gate: {verdict}")

    team_ids, _ = sync_reference_data(conn)
    written = replace_backtest(conn, tables, team_ids, SIMULATIONS, datetime.now(timezone.utc),
                               read_model_version(conn, HOLDOUT_LAST, BACKTEST))
    report = {
        "run_date": datetime.now(timezone.utc).date().isoformat(), "holdout_looks": PROJECTION_HOLDOUT_LOOKS,
        "settings": vars(SETTINGS), "simulations": SIMULATIONS,
        "winner_log_loss": {"simulation": sim_winner, "naive": naive_winner},
        "top3_log_loss": {"simulation": sim_top3, "naive": naive_top3},
        "winner_p_win_by_round": rounds.to_dict(orient="records"),
        "top3_reliability": {"simulation": rel_sim.reset_index().astype({"bin": str}).to_dict(orient="records"),
                             "naive": rel_naive.reset_index().astype({"bin": str}).to_dict(orient="records")},
        "totals_by_stage": stages.reset_index().to_dict(orient="records"),
        "totals_inside_low_high": inside_all,
        "fixture_difficulty_corr": difficulty, "gate_passes": passes, "rows_written": written,
    }
    REPORT_PATH.write_text(json.dumps(report, indent=2, default=float))
    print(f"Wrote {written} backtest projection rows and {REPORT_PATH.name}")
    return 0


def main(argv: list[str]) -> int:
    model = load(HOLDOUT_MODEL_PATH)
    with closing(connect()) as conn:
        if "--fit-sigma" in argv:
            return run_fit(conn, model, sigma_only=True)
        return run_fit(conn, model) if "--fit" in argv else run_replay(conn, model)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
