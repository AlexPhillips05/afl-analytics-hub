# data_pipeline/train_scores.py
"""Predicted totals and margin ranges: tested once, then fitted for live use. RUN ONCE.
Spec: docs/superpowers/specs/2027-01-01-predicted-scores-design.md

1. Totals, walk-forward (validate 2014-2019, 2021): must beat the league's recent average by 2 SE. The ground effect is
   kept only if it adds 2 SE more.
2. Range form on 2018, 2019, 2021: a share of the predicted total only if 2 SE better than fixed points.
3. 2022+: totals scored once if they passed (totals look 1), MAE lower than naive; range coverage 77-83%.
4. Whatever passed is fitted for live use and saved (data/scores_model.joblib).

Usage (from the repo root, data_pipeline venv active):
    python data_pipeline/train_scores.py
"""
import json
import sys
from collections.abc import Callable
from concurrent.futures import ProcessPoolExecutor
from contextlib import closing
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

from db.connection import connect
from db.matches import read_matches
from db.player_matches import read_player_matches
from elo.history import build_history
from elo.tuned import STAGE_A_CONFIG
from layer2.evaluate import MIN_Z, TARGET
from layer2.splits import DEV_FIRST, DEV_LAST, VALIDATION_SEASONS, scored_rows
from lineups.model import TRAIN_FIRST, LineupModel, build_lineup_diff, fit_lineup, folds, out_of_fold
from lineups.model import load as load_lineup
from scores.artifact import ScoreSettings, ScoresModel, save
from scores.ranges import coverage, half_width, interval_score, latest_seasons
from scores.totals import GRIDS, Totals, fit_totals

DATA_DIR = Path(__file__).resolve().parent / "data"
LINEUP_PATH = DATA_DIR / "lineup_model.joblib"
MODEL_PATH = DATA_DIR / "scores_model.joblib"
REPORT_PATH = DATA_DIR / "scores.json"
VALUE_FIRST = 2012
HOLDOUT_FIRST = DEV_LAST + 1
RANGE_SEASONS = (2018, 2019, 2021)
COVERAGE_PASS = (0.77, 0.83)
WORKERS = 6


def paired(a: pd.Series, b: pd.Series) -> dict:
    """Mean and SE of a - b per game (negative: a better)."""
    d = a - b
    diff, se = float(d.mean()), float(d.std(ddof=1) / np.sqrt(len(d)))
    return {"games": len(d), "a": float(a.mean()), "b": float(b.mean()), "diff": diff, "se": se,
            "z": diff / se if se else 0.0, "pass": bool(diff < -MIN_Z * se)}


def show(name: str, r: dict) -> str:
    return f"  {name}: {r['b']:.2f} -> {r['a']:.2f} ({r['diff']:+.3f}, SE {r['se']:.3f}, z {r['z']:+.2f}, {r['games']} games)"


def _fit(args):
    return fit_totals(*args)


def margin_errors(matches, games, lineup: LineupModel) -> pd.Series:
    """Out-of-sample margin error (actual - predicted) of Elo + lineups per scored game: walk-forward to 2021, and
    fitted on seasons to 2021 after that. Indexed by match order."""
    f = build_history(matches, STAGE_A_CONFIG)
    f["elo_diff"], f["vai_diff"] = f["home_rating_pre"] - f["away_rating_pre"], f["home_vai"] - f["away_vai"]
    f[TARGET] = f["home_score"] - f["away_score"]
    f["lineup_diff"] = build_lineup_diff(games, f, lineup.settings, lineup.replacement)
    dev = out_of_fold(f, folds(f))["lineup_margin"]
    rows = f.index[scored_rows(f, HOLDOUT_FIRST, int(f["season"].max()))]
    later = pd.Series(fit_lineup(f, scored_rows(f, TRAIN_FIRST, DEV_LAST)).margin(f.loc[rows]), index=rows)
    margin = pd.concat([dev, later])
    return f.loc[margin.index, TARGET] - margin


def evaluate(matches: list, games: pd.DataFrame, lineup: LineupModel, on_cv: Callable[[dict], None],
             grids=GRIDS, workers: int = WORKERS) -> tuple[dict, ScoresModel | None]:
    """The report, and the model if either part passed. `on_cv` gets the report before 2022+ is scored."""
    latest = max(m.season for m in matches)
    ends = [s - 1 for s in VALIDATION_SEASONS] + [DEV_LAST]
    jobs = [(matches, DEV_FIRST, end, grids) for end in ends]
    if workers > 1:
        with ProcessPoolExecutor(workers) as pool:
            fits = dict(zip(ends, pool.map(_fit, jobs)))
    else:
        fits = {end: _fit(job) for end, job in zip(ends, jobs)}
    report: dict = {"run_date": date.today().isoformat(),
                    "fits": {str(e): {"b": f.b, "naive_half_life": f.naive_half_life, "config": vars(f.config),
                                      "at_grid_edge": list(f.at_grid_edge)} for e, f in fits.items()}}

    # ---- 1. Totals ----
    parts = []
    for s in VALIDATION_SEASONS:
        f = Totals(fits[s - 1], matches).frame
        parts.append(f[scored_rows(f, s, s)])
    oof = pd.concat(parts)
    error = pd.DataFrame({"model": (oof["total"] - oof["actual"]).abs(), "naive": (oof["naive"] - oof["actual"]).abs(),
                          "ground": (oof["total"] + oof["ground"] - oof["actual"]).abs()})
    cv, ground_cv = paired(error["model"], error["naive"]), paired(error["ground"], error["model"])
    totals_ok, ground = cv["pass"], bool(cv["pass"] and ground_cv["pass"])
    report["totals_cv"], report["ground_cv"], report["ground"] = cv, ground_cv, ground
    report["totals_by_season"] = {str(s): {k: float(v) for k, v in g.mean().items()}
                                  for s, g in error.groupby(oof["season"])}
    report["corr_total_actual"] = float(np.corrcoef(oof["total"] - oof["league"], oof["actual"] - oof["league"])[0, 1])
    print("Total points, mean absolute error, walk-forward (2014-2019, 2021)")
    print(show("naive -> model", cv) + f" -> {'PASS' if totals_ok else 'FAIL'}")
    print(show("model -> + ground effect", ground_cv) + f" -> {'keep' if ground else 'leave out'}")
    print("  by season:", {s: {k: round(v, 2) for k, v in r.items()} for s, r in report["totals_by_season"].items()})
    print("  b:", {e: round(f.b, 2) for e, f in fits.items()}, " grid edges:", {e: f.at_grid_edge for e, f in fits.items()})

    # ---- 2. The range's form ----
    errors = margin_errors(matches, games, lineup)
    season = Totals(fits[DEV_LAST], matches).frame["season"]      # same match order
    have = list(VALIDATION_SEASONS)

    def shown(frame: pd.DataFrame) -> pd.Series:
        return frame["total"] + (frame["ground"] if ground else 0.0)

    oof_total, scaled = shown(oof), False
    if totals_ok:
        fixed_s, scaled_s = [], []
        for s in RANGE_SEASONS:
            fit_on = errors.index[season[errors.index].isin(latest_seasons(have, s))]
            val = errors.index[season[errors.index] == s]
            fixed_s.append(pd.Series(interval_score(errors[val], half_width(errors[fit_on])), index=val))
            width = half_width(errors[fit_on], oof_total[fit_on]) * oof_total[val]
            scaled_s.append(pd.Series(interval_score(errors[val], width), index=val))
        form = paired(pd.concat(scaled_s), pd.concat(fixed_s))
        scaled, report["range_form"] = form["pass"], form
        print("\nMargin range, interval score (lower is better)")
        print(show("fixed -> share of the total", form) + f" -> {'share of the total' if scaled else 'fixed'}")
    report["scaled"] = scaled
    on_cv(dict(report))

    # ---- 3. 2022 on ----
    later = errors.index[season[errors.index] >= HOLDOUT_FIRST]
    held = Totals(fits[DEV_LAST], matches).frame
    report["totals_looks"] = int(totals_ok)
    if totals_ok:
        h = held.loc[later]
        hold = paired((shown(h) - h["actual"]).abs(), (h["naive"] - h["actual"]).abs())
        report["totals_holdout"] = hold
        totals_ok = bool(hold["diff"] < 0)
        print(f"\n{HOLDOUT_FIRST}-{latest} (totals look 1)")
        print(show("naive -> model", hold) + f" -> {'PASS' if totals_ok else 'FAIL'}")
    else:
        print("\nTotals failed: 2022+ totals not scored, no look used.")
    scaled = scaled and totals_ok
    fit_on = errors.index[season[errors.index].isin(latest_seasons(have, HOLDOUT_FIRST))]
    past = half_width(errors[fit_on], oof_total[fit_on] if scaled else None)
    width = past * shown(held.loc[later]) if scaled else pd.Series(past, index=later)
    cover = coverage(errors[later], width)
    range_ok = COVERAGE_PASS[0] <= cover <= COVERAGE_PASS[1]
    report["range_holdout"] = {"coverage": cover, "mean_half_width": float(width.mean()), "pass": bool(range_ok),
                               "by_season": {str(s): coverage(errors[i], width[i])
                                             for s, i in later.groupby(season[later]).items()}}
    print(f"  Range: {cover:.1%} of margins inside, {width.mean():.0f} points either side on average -> "
          f"{'PASS' if range_ok else 'FAIL'}; by season "
          f"{ {s: round(v, 3) for s, v in report['range_holdout']['by_season'].items()} }")
    report["totals_adopted"], report["range_adopted"] = bool(totals_ok), bool(range_ok)
    print(f"\nVerdict: predicted scores {'ADOPT' if totals_ok else 'NO'}; margin range {'ADOPT' if range_ok else 'NO'}")
    if not (totals_ok or range_ok):
        return report, None

    # ---- 4. Live fit ----
    def settings(fit, half) -> ScoreSettings:
        return ScoreSettings(totals=fit if totals_ok else None, ground=bool(ground and totals_ok),
                             half_width=half if range_ok and not scaled else None,
                             width_per_total=half if range_ok and scaled else None)

    recent = errors.index[season[errors.index].isin(latest_seasons(season[errors.index].unique(), latest + 1))]
    live_half = half_width(errors[recent], shown(held.loc[recent]) if scaled else None)
    live_fit = fit_totals(matches, DEV_FIRST, latest, grids) if totals_ok else None
    model = ScoresModel(settings(live_fit, live_half), settings(fits[DEV_LAST], past), (DEV_FIRST, latest))
    report["live"] = {"half_width": live_half, "scaled": scaled,
                      "totals": None if live_fit is None else {"b": live_fit.b, "config": vars(live_fit.config),
                                                               "at_grid_edge": list(live_fit.at_grid_edge)}}
    print(f"Live: half-width {live_half:.3f}{' x total' if scaled else ' points'}"
          + (f", b {live_fit.b:.2f}" if live_fit else ""))
    return report, model


def main() -> int:
    if REPORT_PATH.exists():
        print(f"{REPORT_PATH} exists: this test has already been run, and a second run would be another look at "
              "2022-2026.", file=sys.stderr)
        return 1
    if not LINEUP_PATH.exists():
        print(f"{LINEUP_PATH} not found: run train_lineup.py first.", file=sys.stderr)
        return 1
    with closing(connect()) as conn:  # db functions manage their own transactions
        matches, games = read_matches(conn), read_player_matches(conn)
    if games.empty:
        print("No player data: run load_player_matches.py first.", file=sys.stderr)
        return 1
    games = games[games["season"] >= VALUE_FIRST].reset_index(drop=True)
    report, model = evaluate(matches, games, load_lineup(LINEUP_PATH),
                             lambda cv: REPORT_PATH.write_text(json.dumps(cv, indent=2)))
    if model is not None:
        save(model, MODEL_PATH)
        print(f"Saved {MODEL_PATH}")
    REPORT_PATH.write_text(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
