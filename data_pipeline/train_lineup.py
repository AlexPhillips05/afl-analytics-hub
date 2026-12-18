# data_pipeline/train_lineup.py
"""Lineup-aware tipping: evaluate honestly, then refit and save (data/lineup_model.joblib, data/lineup_report.json).

1. Stage A Elo history (no Elo setting has seen 2022+), lineup_diff per game for each grid point (player values from
   AFL API player stats, 2012+).
2. Walk-forward CV (validate 2014-2019, 2021; train from 2013) picks the settings with the lowest pooled MAE.
   Gate: paired MAE difference vs plain Elo (refitted on the same rows) < -MIN_Z SE, and better bits.
3. The 2022+ holdout is scored once (HOLDOUT_LOOKS): MAE lower and bits higher than plain Elo.
4. Refit on 2013-latest with TUNED_CONFIG Elo; `adopted` = both gates passed.

Usage (from the repo root, data_pipeline venv active; after load_player_matches.py; a few minutes):
    python data_pipeline/train_lineup.py
"""
import itertools
import json
import sys
from contextlib import closing
from dataclasses import asdict
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

from db.connection import connect
from db.matches import read_matches
from db.player_matches import read_player_matches
from elo.history import build_history
from elo.tuned import STAGE_A_CONFIG, TUNED_CONFIG
from layer2.evaluate import MIN_Z, TARGET, paired_mae_diff, score
from layer2.splits import DEV_LAST, scored_rows
from lineups.model import (TRAIN_FIRST, LineupModel, LineupSettings, build_lineup_diff, fit_lineup, fit_plain, folds,
                           out_of_fold, save)
from lineups.values import METRICS, ValueSettings, replacement_level, value_track

DATA_DIR = Path(__file__).resolve().parent / "data"
MODEL_PATH = DATA_DIR / "lineup_model.joblib"
REPORT_PATH = DATA_DIR / "lineup_report.json"
VALUE_FIRST = 2012
HOLDOUT_FIRST = DEV_LAST + 1
HOLDOUT_LOOKS = 1   # times the 2022+ holdout has informed a lineup decision
GRID = dict(metric=METRICS, half_life=(10.0, 25.0, 50.0), shrink=(3.0, 10.0), replacement_quantile=(0.2, 0.35),
            baseline_half_life=(3.0, 8.0, 20.0))


def elo_frame(matches, config) -> pd.DataFrame:
    h = build_history(matches, config)
    h["elo_diff"] = h["home_rating_pre"] - h["away_rating_pre"]
    h["vai_diff"] = h["home_vai"] - h["away_vai"]
    h[TARGET] = h["home_score"] - h["away_score"]
    return h


def grid() -> list[LineupSettings]:
    keys = list(GRID)
    out = []
    for combo in itertools.product(*GRID.values()):
        g = dict(zip(keys, combo))
        bh = g.pop("baseline_half_life")
        out.append(LineupSettings(ValueSettings(**g), bh))
    return out


def scores(margin, prob, frame) -> dict:
    return score(pd.Series(margin, index=frame.index), np.asarray(prob), frame)


def table(rows: dict[str, dict]) -> str:
    lines = [f"  {'model':<14}{'games':>7}{'MAE':>9}{'tipping':>10}{'bits/game':>11}"]
    for name, s in rows.items():
        lines.append(f"  {name:<14}{s['games']:>7}{s['mae']:>9.3f}{s['tip_accuracy']:>10.4f}{s['bits_per_game']:>11.4f}")
    return "\n".join(lines)


def main() -> int:
    with closing(connect()) as conn:  # db functions manage their own transactions
        matches, games = read_matches(conn), read_player_matches(conn)
    if games.empty:
        print("No player data: run load_player_matches.py first.", file=sys.stderr)
        return 1
    latest = max(m.season for m in matches)
    games = games[games["season"] >= VALUE_FIRST].reset_index(drop=True)
    replacements = {(m, q): replacement_level(games, m, q, VALUE_FIRST, DEV_LAST)
                    for m in GRID["metric"] for q in GRID["replacement_quantile"]}

    # ---- 1-2. CV on development seasons (Stage A Elo) ----
    hist = elo_frame(matches, STAGE_A_CONFIG)
    fold_list = folds(hist)
    best = None
    for settings in grid():
        r = replacements[(settings.value.metric, settings.value.replacement_quantile)]
        frame = hist.assign(lineup_diff=build_lineup_diff(games, hist, settings, r))
        oof = out_of_fold(frame, fold_list)
        mae = float(np.mean(np.abs(oof["lineup_margin"] - frame.loc[oof.index, TARGET])))
        if best is None or mae < best[0]:
            best = (mae, settings, r, frame, oof)
    _, settings, replacement, frame, oof = best
    val = frame.loc[oof.index]
    cv = {"plain elo": scores(oof["elo_margin"], oof["elo_prob"], val),
          "lineup": scores(oof["lineup_margin"], oof["lineup_prob"], val)}
    diff, se = paired_mae_diff(oof["lineup_margin"], oof["elo_margin"], frame)
    cv_pass = diff < -MIN_Z * se and cv["lineup"]["bits_per_game"] > cv["plain elo"]["bits_per_game"]
    print(f"Walk-forward CV (validate {fold_list[0][0]}-{fold_list[-1][0]}, excl. 2020; train from {TRAIN_FIRST})")
    print(f"  best settings: {settings} (replacement level {replacement:.2f})")
    print(table(cv))
    print(f"  MAE vs plain Elo {diff:+.3f} (SE {se:.3f}, z {diff / se:+.2f}); bits "
          f"{cv['lineup']['bits_per_game'] - cv['plain elo']['bits_per_game']:+.4f}. "
          f"CV gate (>= {MIN_Z:g} SE and better bits): {'PASS' if cv_pass else 'FAIL'}\n")

    # ---- 3. Holdout, scored once ----
    train = scored_rows(frame, TRAIN_FIRST, DEV_LAST)
    hold = frame[scored_rows(frame, HOLDOUT_FIRST, latest)]
    lineup_h, plain_h = fit_lineup(frame, train), fit_plain(frame, train)
    holdout = {"plain elo": scores(plain_h.margin(hold), plain_h.prob(hold), hold),
               "lineup": scores(lineup_h.margin(hold), lineup_h.prob(hold), hold)}
    holdout_pass = (holdout["lineup"]["mae"] < holdout["plain elo"]["mae"]
                    and holdout["lineup"]["bits_per_game"] > holdout["plain elo"]["bits_per_game"])
    flips = float(np.mean((lineup_h.prob(hold) >= 0.5) != (plain_h.prob(hold) >= 0.5)))
    print(f"Holdout {HOLDOUT_FIRST}-{latest} (look {HOLDOUT_LOOKS}); beta {lineup_h.beta:.3f} Elo per unit")
    print(table(holdout))
    print(f"  tips flipped by lineups: {flips:.1%}. Holdout gate: {'PASS' if holdout_pass else 'FAIL'}\n")

    # ---- 4. Refit for live use (TUNED_CONFIG Elo) ----
    live_hist = elo_frame(matches, TUNED_CONFIG)
    live = live_hist.assign(lineup_diff=build_lineup_diff(games, live_hist, settings, replacement))
    fit = fit_lineup(live, scored_rows(live, TRAIN_FIRST, latest))
    adopted = bool(cv_pass and holdout_pass)
    model = LineupModel(settings=settings, replacement=replacement, beta=fit.beta,
                        points_per_unit=fit.points_per_unit, holdout_beta=lineup_h.beta, adopted=adopted,
                        trained_seasons=(TRAIN_FIRST, latest))
    save(model, MODEL_PATH)

    # Sanity: what each of the 20 most valuable current players' absence is worth (replaced at replacement level).
    _, current = value_track(games, settings.value, replacement)
    names = games.drop_duplicates("player_id", keep="last").set_index("player_id")
    top = sorted(current.items(), key=lambda kv: kv[1], reverse=True)[:20]
    effects = [{"player": f"{names.at[p, 'given_name']} {names.at[p, 'surname']}", "team": names.at[p, "team"],
                "value": round(v, 2), "absence_points": round(-fit.points_per_unit * (v - replacement), 2),
                "absence_elo": round(-fit.beta * (v - replacement), 1)} for p, v in top]
    print("Absence effects (points of margin), top 20 players:")
    for e in effects:
        print(f"  {e['player']:<26}{e['team']:<18}{e['absence_points']:>+7.2f} pts ({e['absence_elo']:+.1f} Elo)")
    print(f"\nVerdict: {'ADOPT' if adopted else 'KEEP PLAIN ELO'} (live beta {fit.beta:.3f} Elo per unit, "
          f"{fit.points_per_unit:.3f} points per unit). Saved {MODEL_PATH}")

    REPORT_PATH.write_text(json.dumps({
        "run_date": date.today().isoformat(), "settings": asdict(settings), "replacement": replacement,
        "cv": cv, "cv_mae_diff": diff, "cv_mae_se": se, "cv_pass": cv_pass,
        "holdout": holdout, "holdout_looks": HOLDOUT_LOOKS, "holdout_pass": holdout_pass, "holdout_flips": flips,
        "beta": fit.beta, "points_per_unit": fit.points_per_unit, "holdout_beta": lineup_h.beta,
        "adopted": adopted, "absence_effects": effects,
    }, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
