# data_pipeline/train_elo_lineup.py
"""Phase 2 (lineup-aware Elo updates): evaluate against phase 1, then refit and save.

One shared β (Elo points per lineup unit) inside the engine's expected result; every other Elo constant unchanged.
1. Lineup diffs per match from phase 1's settings (data/lineup_model.joblib); one engine run per β (Stage A).
2. Walk-forward CV (validate 2014-2019, 2021; train from 2013): β by bits on earlier seasons, margin line refitted;
   compared with phase 1's out-of-fold predictions on the same games. Gate: MAE better by >= MIN_Z SE and better bits.
3. Holdout 2022+ scored once (HOLDOUT_LOOKS = 2 for lineup work): MAE lower and bits higher than phase 1.
4. Refit with TUNED_CONFIG constants; adopted = both gates.

Usage (from the repo root, data_pipeline venv active; after train_lineup.py; a few minutes):
    python data_pipeline/train_elo_lineup.py
"""
import dataclasses
import json
import sys
from contextlib import closing
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

from db.connection import connect
from db.matches import read_matches
from db.player_matches import read_player_matches
from elo.evaluation import end_of_season_ratings
from elo.history import build_history
from elo.tuned import STAGE_A_CONFIG, TUNED_CONFIG
from layer2.evaluate import MIN_Z, TARGET, paired_mae_diff, score
from layer2.splits import DEV_LAST, scored_rows
from lineups.elo_link import match_lineup_diffs, with_lineup_diffs
from lineups.elo_model import (BETAS, MARGIN_COLUMNS, EloLineupModel, choose_beta, fit_margin, margin_frame,
                               phase2_out_of_fold, save)
from lineups.model import TRAIN_FIRST, fit_lineup, fit_plain, folds, load, out_of_fold

DATA_DIR = Path(__file__).resolve().parent / "data"
PHASE1_PATH = DATA_DIR / "lineup_model.joblib"
MODEL_PATH = DATA_DIR / "elo_lineup_model.joblib"
REPORT_PATH = DATA_DIR / "elo_lineup_report.json"
VALUE_FIRST = 2012
HOLDOUT_FIRST = DEV_LAST + 1
HOLDOUT_LOOKS = 2   # lineup work: 1 = phase 1 (train_lineup.py), 2 = this phase 2 run


def runs(matches, config) -> dict[float, pd.DataFrame]:
    return {b: build_history(matches, dataclasses.replace(config, lineup_beta=b)) for b in BETAS}


def scores(margin, prob, frame) -> dict:
    return score(pd.Series(np.asarray(margin), index=frame.index), np.asarray(prob), frame)


def table(rows: dict[str, dict]) -> str:
    lines = [f"  {'model':<14}{'games':>7}{'MAE':>9}{'tipping':>10}{'bits/game':>11}"]
    for name, s in rows.items():
        lines.append(f"  {name:<14}{s['games']:>7}{s['mae']:>9.3f}{s['tip_accuracy']:>10.4f}{s['bits_per_game']:>11.4f}")
    return "\n".join(lines)


def main() -> int:
    if not PHASE1_PATH.exists():
        print(f"{PHASE1_PATH} not found: run train_lineup.py first.", file=sys.stderr)
        return 1
    phase1 = load(PHASE1_PATH)
    with closing(connect()) as conn:  # db functions manage their own transactions
        matches, games = read_matches(conn), read_player_matches(conn)
    games = games[games["season"] >= VALUE_FIRST].reset_index(drop=True)
    latest = max(m.season for m in matches)
    lineup_matches = with_lineup_diffs(matches, match_lineup_diffs(games, matches, phase1.settings,
                                                                   phase1.replacement))

    # ---- 1-2. CV (Stage A) ----
    stage = runs(lineup_matches, STAGE_A_CONFIG)
    p1_frame = margin_frame(stage[0.0])                       # beta 0 = plain Stage A Elo
    p1_frame["lineup_diff"] = [m.lineup_diff for m in lineup_matches]
    fold_list = folds(p1_frame)
    p1 = out_of_fold(p1_frame, fold_list)
    p2 = phase2_out_of_fold(stage)
    assert p1.index.equals(p2.index), "phase 1 and phase 2 must be scored on the same games"
    val = p1_frame.loc[p1.index]
    cv = {"plain elo": scores(p1["elo_margin"], p1["elo_prob"], val),
          "phase 1": scores(p1["lineup_margin"], p1["lineup_prob"], val),
          "phase 2": scores(p2["margin"], p2["prob"], val)}
    diff, se = paired_mae_diff(p2["margin"], p1["lineup_margin"], p1_frame)
    cv_pass = diff < -MIN_Z * se and cv["phase 2"]["bits_per_game"] > cv["phase 1"]["bits_per_game"]
    fold_betas = {int(s): float(p2.loc[val.index[val["season"] == s], "beta"].iloc[0]) for s, *_ in fold_list}
    print("Walk-forward CV (validate 2014-2019 and 2021; train from 2013), Stage A constants")
    print(f"  beta chosen per fold: {fold_betas}")
    print(table(cv))
    print(f"  phase 2 vs phase 1: MAE {diff:+.3f} (SE {se:.3f}, z {diff / se:+.2f}); bits "
          f"{cv['phase 2']['bits_per_game'] - cv['phase 1']['bits_per_game']:+.4f}. "
          f"CV gate: {'PASS' if cv_pass else 'FAIL'}\n")

    # ---- 3. Holdout, scored once ----
    hold_beta = choose_beta(stage, TRAIN_FIRST, DEV_LAST)
    f2 = margin_frame(stage[hold_beta])
    train2, hold2 = scored_rows(f2, TRAIN_FIRST, DEV_LAST), scored_rows(f2, HOLDOUT_FIRST, latest)
    hold_margin = fit_margin(f2, train2)
    train1, hold1 = scored_rows(p1_frame, TRAIN_FIRST, DEV_LAST), scored_rows(p1_frame, HOLDOUT_FIRST, latest)
    l1, plain = fit_lineup(p1_frame, train1), fit_plain(p1_frame, train1)
    h1, h2 = p1_frame[hold1], f2[hold2]
    holdout = {"plain elo": scores(plain.margin(h1), plain.prob(h1), h1),
               "phase 1": scores(l1.margin(h1), l1.prob(h1), h1),
               "phase 2": scores(hold_margin.predict(h2[MARGIN_COLUMNS].astype(float)),
                                 h2["expected_home_win_prob"], h2)}
    holdout_pass = (holdout["phase 2"]["mae"] < holdout["phase 1"]["mae"]
                    and holdout["phase 2"]["bits_per_game"] > holdout["phase 1"]["bits_per_game"])
    print(f"Holdout {HOLDOUT_FIRST}-{latest} (lineup look {HOLDOUT_LOOKS}); beta {hold_beta:g}")
    print(table(holdout))
    print(f"  Holdout gate: {'PASS' if holdout_pass else 'FAIL'}\n")

    # ---- 4. Live refit (TUNED_CONFIG constants) ----
    tuned = runs(lineup_matches, TUNED_CONFIG)
    live_beta = choose_beta(tuned, TRAIN_FIRST, latest)
    fl = margin_frame(tuned[live_beta])
    live_margin = fit_margin(fl, scored_rows(fl, TRAIN_FIRST, latest))
    adopted = bool(cv_pass and holdout_pass)
    save(EloLineupModel(beta=live_beta, margin=live_margin, holdout_beta=hold_beta, holdout_margin=hold_margin,
                        adopted=adopted, settings=phase1.settings, replacement=phase1.replacement,
                        trained_seasons=(TRAIN_FIRST, latest)), MODEL_PATH)

    end = end_of_season_ratings(tuned[live_beta]).query("season == @latest").set_index("team")["rating"]
    base = end_of_season_ratings(tuned[0.0]).query("season == @latest").set_index("team")["rating"]
    moves = (end - base).sort_values()
    print(f"End of {latest} ratings, phase 2 (beta {live_beta:g}) minus plain tuned Elo:")
    for team, d in moves.items():
        print(f"  {team:<18}{base[team]:>7.0f} -> {end[team]:>7.0f}  ({d:+.0f})")
    print(f"\nVerdict: {'ADOPT' if adopted else 'KEEP PHASE 1'} (live beta {live_beta:g}, margin "
          f"{live_margin.coef_[0]:.4f} pts per Elo). Saved {MODEL_PATH}")

    REPORT_PATH.write_text(json.dumps({
        "run_date": date.today().isoformat(), "betas": list(BETAS), "cv": cv, "cv_fold_betas": fold_betas,
        "cv_mae_diff_vs_phase1": diff, "cv_mae_se": se, "cv_pass": cv_pass, "holdout": holdout,
        "holdout_beta": hold_beta, "holdout_looks": HOLDOUT_LOOKS, "holdout_pass": holdout_pass,
        "live_beta": live_beta, "live_points_per_elo": float(live_margin.coef_[0]), "adopted": adopted,
        "rating_moves": {t: round(float(d), 1) for t, d in moves.items()},
    }, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
