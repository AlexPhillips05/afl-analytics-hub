"""Player trends lasting-impact model (spec 2026-12-23-fantasy-player-trends): walk-forward CV on 2021-2023 (folds
2022, 2023; CBA and kick-in data start in 2021), the gate on window 5, then ONE look at 2024-2026, then a refit on
2021-2026 for live use. Windows 3 and 8 use window 5's alpha and verdict.

Saves data/trends_holdout_model.joblib (fit 2021-2023: backtest rows), data/trends_model.joblib (live) and
data/trends_report.json. A run whose gate passes scores the holdout: then bump TRENDS_HOLDOUT_LOOKS and record why.

Usage (from the repo root, data_pipeline venv active; after load_player_matches.py):
    python data_pipeline/train_trends.py
"""
import json
import sys
from contextlib import closing
from datetime import date

import pandas as pd

from fantasy.evaluate import MIN_Z
from db.connection import connect
from db.player_matches import read_player_matches
from trends.measures import MODEL_MEASURES, WINDOWS, as_of_rounds, game_values, next_games_target, trend_rows
from trends.model import (HOLDOUT_MODEL_PATH, INPUTS, MODEL_PATH, TrendsModel, choose_alpha, design, fit_ridge, gate,
                          gap_sds, holdout_report, save_model)

DEV = (2021, 2022, 2023)
FOLDS = (2022, 2023)
HOLDOUT = (2024, 2025, 2026)
GATE_WINDOW = 5
# Times the 2024-2026 holdout has been scored by this script (looks already spent). 0: the first run (2026-12-23)
# failed the gate, so the holdout was never scored; a run that passes scores look TRENDS_HOLDOUT_LOOKS + 1.
# The gate and holdout SEs are clustered by player-season (developer decision, 2026-12-23); se_by_row is kept for
# reference.
# Round 2 (2026-12-23; rows from a player's 3rd game, involved-only share SDs): the gate passed, so the holdout
# was scored once (look 1) and the model adopted.
TRENDS_HOLDOUT_LOOKS = 1
REPORT_PATH = MODEL_PATH.parent / "trends_report.json"


def fitting_frame(games: pd.DataFrame, seasons, window: int) -> pd.DataFrame:
    """design() inputs + season, after_round, player_id, target (next 5 games minus season average) for every listed
    player with 5 more games, at every round of `seasons`."""
    parts = []
    for s in seasons:
        for r in as_of_rounds(games, s):
            rows = trend_rows(games, s, r, window)
            y = next_games_target(games, s, r)
            rows = rows[rows["player_id"].isin(y.index)]
            if rows.empty:
                continue
            target = y.reindex(rows["player_id"]).to_numpy() - rows["season_fantasy_points"].to_numpy()
            keep = {f"{k}_{m}": rows[f"{k}_{m}"].to_numpy() for m in MODEL_MEASURES for k in ("season", "recent")}
            parts.append(design(rows).assign(season=s, after_round=r, player_id=rows["player_id"].to_numpy(),
                                             target=target, **keep))
    return pd.concat(parts, ignore_index=True)


def _vs_line(label: str, v: dict) -> str:
    return (f"{label}: diff {v['diff']:.4f}, se {v['se']:.4f} (z {v['diff'] / v['se']:.2f}), "
            f"se_by_row {v['se_by_row']:.4f}")


def main() -> int:
    with closing(connect()) as conn:
        games = game_values(read_player_matches(conn))
    frames = {w: fitting_frame(games, (*DEV, *HOLDOUT), w) for w in WINDOWS}
    dev = {w: f[f["season"].isin(DEV)] for w, f in frames.items()}
    alpha, maes = choose_alpha(dev[GATE_WINDOW], FOLDS)
    passed, gate_report = gate(dev[GATE_WINDOW], FOLDS, alpha)
    # Windows 3 and 8 follow window 5's verdict: their "passed" flags here are information only.
    validation = {w: gate(dev[w], FOLDS, alpha)[1] for w in WINDOWS}
    print(f"Alpha {alpha} (walk-forward MAE by alpha {maes})")
    print(f"Gate (window {GATE_WINDOW}): rows {gate_report['rows']}, clusters {gate_report['clusters']}, "
          f"MAE {gate_report['mae']:.4f}, passed {gate_report['passed']}")
    print(_vs_line("  vs zero  ", gate_report["vs_zero"]))
    print(_vs_line("  vs points", gate_report["vs_points"]))
    holdout = None
    if passed:
        holdout = {w: holdout_report(dev[w], frames[w][frames[w]["season"].isin(HOLDOUT)], alpha) for w in WINDOWS}
        for w in WINDOWS:
            h = holdout[w]
            print(f"Holdout 2024-2026 (look {TRENDS_HOLDOUT_LOOKS + 1}) window {w}: rows {h['rows']}, "
                  f"MAE {h['mae']:.4f} "
                  f"(zero {h['mae_zero']:.4f}, points {h['mae_points']:.4f})")
            print(_vs_line("  vs zero  ", h["vs_zero"]))
            print(_vs_line("  vs points", h["vs_points"]))
            print(f"  top20 risers/fallers mean target: model {h['top20']['model']}, "
                  f"points gap {h['top20']['points_gap']}")
    else:
        print("Gate FAILED: no holdout look; Biggest movers will rank by size of change")
    gap_sd = {w: gap_sds(dev[w]) for w in WINDOWS}      # shares: involved players only (decision 2)
    holdout_passed = bool(holdout) and all(
        holdout[GATE_WINDOW][k]["diff"] < -MIN_Z * holdout[GATE_WINDOW][k]["se"] for k in ("vs_zero", "vs_points"))
    adopted = passed and holdout_passed
    print(f"Gate passed {passed}; holdout passed (window {GATE_WINDOW}) {holdout_passed}; adopted {adopted}")
    looks = TRENDS_HOLDOUT_LOOKS + (1 if passed else 0)
    report = {"trained": date.today().isoformat(), "holdout_looks": looks, "alpha": alpha,
              "alpha_mae": maes, "gate": gate_report, "validation": validation, "holdout": holdout,
              "adopted": adopted, "gate_passed": passed, "holdout_passed": holdout_passed, "rows": {w: int(len(f)) for w, f in frames.items()}, "gap_sd": gap_sd}
    held = TrendsModel(alpha, {w: fit_ridge(dev[w][list(INPUTS)], dev[w]["target"], alpha) for w in WINDOWS}, gap_sd,
                       adopted, f"fit {DEV[0]}-{DEV[-1]}", report)
    live = TrendsModel(alpha, {w: fit_ridge(f[list(INPUTS)], f["target"], alpha) for w, f in frames.items()}, gap_sd,
                       adopted, f"live {DEV[0]}-{HOLDOUT[-1]} {date.today().isoformat()}", report)
    save_model(held, HOLDOUT_MODEL_PATH)
    save_model(live, MODEL_PATH)
    REPORT_PATH.write_text(json.dumps(report, indent=2, default=float))
    print(f"{'ADOPTED' if adopted else 'NOT adopted'}; saved {HOLDOUT_MODEL_PATH.name}, {MODEL_PATH.name}, "
          f"{REPORT_PATH.name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
