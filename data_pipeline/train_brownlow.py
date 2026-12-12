"""Train and honestly evaluate the Brownlow vote model, then refit and save it.

1. Features for every counted home-and-away game with coaches votes (2012 onwards).
2. Walk-forward CV on 2012-2021 (validate 2015-2021): feature groups, then each model's penalty.
3. Plackett–Luce is kept unless the ordinal baseline beats it in CV by MIN_Z standard errors (per-game paired
   log-probability) AND on the 2022-2026 holdout. The holdout is scored once per decision (HOLDOUT_LOOKS).
4. The chosen model is saved twice: fitted on 2012-2021 (for seed_brownlow_backtest.py) and on every counted season
   (for estimate_brownlow.py). Report: data/brownlow_report.json.

Usage (from the repo root, data_pipeline venv active; after load_player_matches.py; a minute or two):
    python data_pipeline/train_brownlow.py
"""
import json
import sys
from contextlib import closing
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

from brownlow.artifact import BrownlowModel, save
from brownlow.evaluate import (MIN_Z, beats, coaches_order_probs, paired_diff, probability_frame, season_summary,
                               season_totals, three_vote_hit_rate, top3_exact_rate)
from brownlow.features import build_features, training_rows
from brownlow.plackett_luce import sequence_log_probs
from brownlow.scaling import chosen_rows, game_starts
from brownlow.training import (DEV_FIRST, DEV_LAST, HOLDOUT_FIRST, HOLDOUT_LAST, VALIDATION_SEASONS, arrays,
                               fit, fit_temperature, oof_scores, seasons, select_alpha, select_groups)
from db.connection import connect
from db.player_matches import read_player_matches

DATA_DIR = Path(__file__).resolve().parent / "data"
MODEL_PATH = DATA_DIR / "brownlow_model.joblib"
HOLDOUT_MODEL_PATH = DATA_DIR / "brownlow_holdout_model.joblib"
REPORT_PATH = DATA_DIR / "brownlow_report.json"
# Times the 2022-2026 holdout has informed a decision. Raise it each time a holdout result changes a choice.
# 1: Plackett–Luce vs ordinal (2026-12-12). 2: the temperature (brownlow-projection, 2026-12-12).
HOLDOUT_LOOKS = 2


def per_season(rows: pd.DataFrame, probs: np.ndarray, log_probs: np.ndarray | None) -> dict:
    """Metrics per season for one model's predictions on `rows`."""
    pf = probability_frame(rows, probs)
    games = rows.drop_duplicates("match_id")["season"].to_numpy()
    out = {}
    for season in sorted(pf["season"].unique()):
        one = pf[pf["season"] == season]
        entry = {"games": int(one["match_id"].nunique()), "three_vote_hit_rate": three_vote_hit_rate(one),
                 "top3_exact_rate": top3_exact_rate(one), **season_summary(season_totals(one))}
        if log_probs is not None:
            entry["mean_log_prob"] = float(log_probs[games == season].mean())
        out[int(season)] = entry
    return out


def main() -> int:
    with closing(connect()) as conn:
        frame = read_player_matches(conn)
    if frame.empty:
        print("No player_matches: run load_player_matches.py first.", file=sys.stderr)
        return 1
    features = build_features(frame)
    rows = features[training_rows(features)]
    rating = frame.loc[rows.index, "rating_points"]
    dev = seasons(rows, DEV_FIRST, DEV_LAST)
    print(f"Training rows: {len(rows)} ({rows['match_id'].nunique()} games, seasons "
          f"{rows['season'].min()}-{rows['season'].max()})")

    columns, _, steps = select_groups(dev)
    for s in steps:
        print(f"  group {s.group:<11} CV mean log-prob {s.cv_log_prob:.4f} {'kept' if s.kept else 'dropped'}")
    cv = {kind: select_alpha(kind, dev, columns) for kind in ("plackett_luce", "ordinal")}
    diff, se = paired_diff(cv["ordinal"][1], cv["plackett_luce"][1])
    ordinal_cv = beats(cv["ordinal"][1], cv["plackett_luce"][1])
    print(f"CV mean log-prob: Plackett–Luce {cv['plackett_luce'][1].mean():.4f} (alpha {cv['plackett_luce'][0]}), "
          f"ordinal {cv['ordinal'][1].mean():.4f} (alpha {cv['ordinal'][0]}); ordinal - PL {diff:+.4f} "
          f"(SE {se:.4f}) -> {'ordinal passes' if ordinal_cv else 'Plackett–Luce stays'}")

    holdout = seasons(rows, HOLDOUT_FIRST, HOLDOUT_LAST)
    dev_models = {kind: fit(kind, cv[kind][0], dev, columns) for kind in cv}
    held = {}
    for kind, model in dev_models.items():
        X, game, votes = arrays(holdout, columns)
        log_probs = model.log_prob_by_game(X, game, votes)
        held[kind] = {"pooled_mean_log_prob": float(log_probs.mean()),
                      "seasons": per_season(holdout, model.predict(X, game), log_probs)}
    held["benchmark"] = {"seasons": per_season(holdout, coaches_order_probs(holdout, rating.loc[holdout.index]), None)}
    ordinal_holdout = held["ordinal"]["pooled_mean_log_prob"] > held["plackett_luce"]["pooled_mean_log_prob"]
    kind = "ordinal" if ordinal_cv and ordinal_holdout else "plackett_luce"
    alpha = cv[kind][0]

    temperature, calibration = 1.0, None
    if kind == "plackett_luce":
        scores, game, votes = oof_scores(alpha, dev, columns)
        temperature = fit_temperature(scores, game, votes)
        starts = game_starts(game)
        chosen = chosen_rows(votes, starts)
        Xh, gh, vh = arrays(holdout, columns)
        hs, h_starts = dev_models[kind].scores(Xh), game_starts(gh)
        h_chosen = chosen_rows(vh, h_starts)
        calibration = {
            "temperature": temperature,
            "cv_before": float(sequence_log_probs(scores, starts, chosen).mean()),
            "cv_after": float(sequence_log_probs(scores / temperature, starts, chosen).mean()),
            "holdout_before": float(sequence_log_probs(hs, h_starts, h_chosen).mean()),
            "holdout_after": float(sequence_log_probs(hs / temperature, h_starts, h_chosen).mean()),
        }
        print(f"Temperature {temperature:.3f}: CV mean log-prob {calibration['cv_before']:.4f} -> "
              f"{calibration['cv_after']:.4f}; holdout {calibration['holdout_before']:.4f} -> "
              f"{calibration['holdout_after']:.4f}")

    for name, result in held.items():
        print(f"Holdout {name}:")
        for season, m in result["seasons"].items():
            ll = f" log-prob {m['mean_log_prob']:.3f}" if "mean_log_prob" in m else ""
            print(f"  {season}: 3-vote hit {m['three_vote_hit_rate']:.1%}, top-3 exact {m['top3_exact_rate']:.1%}, "
                  f"top-20 MAE {m['top20_mae']:.1f}, top-10 overlap {m['top10_overlap']}, "
                  f"winner ranked {m['winner_predicted_rank']}{ll}")
    print(f"Chosen: {kind} (alpha {alpha})")

    today = date.today().isoformat()
    save(BrownlowModel(kind, dev_models[kind], columns, alpha, (DEV_FIRST, DEV_LAST),
                       f"{kind}-{DEV_FIRST}-{DEV_LAST}-holdout-{today}", temperature), HOLDOUT_MODEL_PATH)
    first, last = int(rows["season"].min()), int(rows["season"].max())
    final = BrownlowModel(kind, fit(kind, alpha, rows, columns), columns, alpha, (first, last),
                          f"{kind}-{first}-{last}-{today}", temperature)
    save(final, MODEL_PATH)

    report = {
        "run_date": today, "holdout_looks": HOLDOUT_LOOKS, "dev_seasons": [DEV_FIRST, DEV_LAST],
        "validation_seasons": list(VALIDATION_SEASONS), "min_z": MIN_Z,
        "feature_steps": [vars(s) for s in steps], "features": columns,
        "cv": {k: {"alpha": a, "mean_log_prob": float(ll.mean())} for k, (a, ll) in cv.items()}
              | {"ordinal_minus_pl": {"mean": diff, "se": se}, "ordinal_passes_cv": ordinal_cv},
        "holdout": held, "chosen": kind,
        "calibration": calibration, "final": {"trained_seasons": [first, last], "version": final.version},
    }
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    REPORT_PATH.write_text(json.dumps(report, indent=2))
    print(f"Saved {MODEL_PATH.name} ({final.version}), {HOLDOUT_MODEL_PATH.name} and {REPORT_PATH.name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
