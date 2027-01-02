"""Train the AFL Fantasy model: settings, component and model choice in walk-forward CV (validate 2015-2019, 2021),
one look at the 2022-2026 holdout, then a refit on every season for live use.

Writes data/fantasy_model.joblib (live), data/fantasy_holdout_model.joblib (2012-2021 fit, for
seed_fantasy_backtest.py) and data/fantasy_report.json. Takes several minutes.

Usage (from the repo root, data_pipeline venv active; after load_player_matches.py):
    python data_pipeline/train_fantasy.py
"""
import json
import sys
from contextlib import closing
from dataclasses import replace
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

from db.connection import connect
from db.matches import read_matches
from db.player_matches import read_player_matches
from elo.history import build_history
from elo.tuned import STAGE_A_CONFIG
from fantasy.artifact import FantasyModel, save
from fantasy.direct import DIRECT_KINDS
from fantasy.evaluate import (breakdown, cv_gate, experience_bucket, metrics, paired_diff, status_labels)
from fantasy.features import with_previous_positions
from fantasy.load import games_frame
from fantasy.rates import STAT_KINDS
from fantasy.scoring import STATS, fantasy_score
from fantasy.tog import TOG_KINDS
from fantasy.training import (DEV_LAST, FIRST_SEASON, HOLDOUT_FIRST, HOLDOUT_LAST, SETTINGS_GRID, VALIDATION_SEASONS,
                              baseline, choose, expected_score, fit_components, fit_ruck, make_folds, mae,
                              oof_baseline, oof_direct, oof_rate, oof_tog, rate_deviance, select_settings, trainable)

DATA_DIR = Path(__file__).resolve().parent / "data"
MODEL_PATH = DATA_DIR / "fantasy_model.joblib"
HOLDOUT_MODEL_PATH = DATA_DIR / "fantasy_holdout_model.joblib"
REPORT_PATH = DATA_DIR / "fantasy_report.json"
ABSENCES_PATH = DATA_DIR / "fantasy_absences.json"     # fit_fantasy_absences.py: the teammate-absence parts in use
RUCK_PATH = DATA_DIR / "fantasy_ruck.json"             # fit_fantasy_ruck.py: whether ruckmen get their own set
# Times the 2022-2026 holdout has been scored. Look 2 (2026-12-15): ranges refitted out-of-fold (spec 2); point
# predictions unchanged.
# Look 3 (2026-12-22): seed_fantasy_backtest.py re-scored 2022-2026 with the spec 5 ramp-up (point predictions x ramp
# factors; this script's model unchanged).
# Look 4 (2026-12-23): seed_fantasy_backtest.py re-scored 2022-2026 with ranges from fit_fantasy_ranges.py (10/50/90%
# from 2015-2021 out-of-fold errors by expected-score band; point predictions unchanged): coverage 75.7% -> 80.1%.
# Look 5 (2026-12-28): fit_fantasy_absences.py scored the teammate-absence parts once, before the ramp-up.
# Look 6 (2026-12-28): fit_fantasy_ruck.py scored the ruckmen's set once, on ruckmen only, before the ramp-up.
# Look 7 (2027-01-01): seed_fantasy_backtest.py re-scored 2022-2026 with the season model's share and the new-player
# model, as live (both adopted by their own tests first; this script's model unchanged).
# Look 8 (2027-01-02): fit_fantasy_in_season.py scored a small move towards this season's average once (MAE 16.381 ->
# 16.362 on players with a game this season; data/fantasy_in_season.json); this script's model unchanged.
# A next run of this script is look 9.
HOLDOUT_LOOKS = 8
HOLDOUT_DRAWS = 1000


def absence_parts() -> tuple[str, ...]:
    """The adopted absence parts (none before fit_fantasy_absences.py has adopted any)."""
    if not ABSENCES_PATH.exists():
        return ()
    report = json.loads(ABSENCES_PATH.read_text())
    return tuple(report["parts"]) if report["adopted"] else ()


def ruck_adopted() -> bool:
    return RUCK_PATH.exists() and json.loads(RUCK_PATH.read_text())["adopted"]


def win_probabilities(conn) -> dict[str, float]:
    """Pre-game home win probability per match from Elo with STAGE_A_CONFIG (no setting has seen 2022+); the same
    source as the stored backtest tips."""
    history = build_history(read_matches(conn), STAGE_A_CONFIG)
    return dict(zip(history["match_id"], history["expected_home_win_prob"]))


def check_formula(pm: pd.DataFrame) -> None:
    bad = int((fantasy_score(pm[list(STATS)].astype(float)) != pm["fantasy_points"].astype(float)).sum())
    if bad:
        raise SystemExit(f"{bad} stored fantasy scores don't match fantasy/scoring.py: check the weights")


def main() -> int:
    with closing(connect()) as conn:
        pm = read_player_matches(conn)
        if pm.empty:
            print("No player_matches: run load_player_matches.py first.", file=sys.stderr)
            return 1
        win = win_probabilities(conn)
    check_formula(pm)
    games = games_frame(pm, win)
    print(f"{len(games)} player games, {games['season'].min()}-{games['season'].max()}")

    parts = absence_parts()
    settings, f, settings_table = select_settings(games, tuple(replace(s, parts=parts) for s in SETTINGS_GRID))
    print("Settings (CV MAE, per-stat GLM):", *(f"  {r}" for r in settings_table), f"-> {settings}", sep="\n")
    folds = make_folds(f)
    val = pd.Index(np.concatenate([va for _, _, va in folds]))
    actual = f.loc[val, "fantasy_points"]

    tog_oof = {k: oof_tog(k, f, folds, parts) for k in TOG_KINDS}
    tog_mae = {k: float(np.mean(np.abs(v - f.loc[v.index, "time_on_ground"]))) for k, v in tog_oof.items()}
    tog_kind = min(tog_mae, key=tog_mae.get)
    print(f"TOG CV MAE {tog_mae} -> {tog_kind}")

    rate_oof = {s: {k: oof_rate(s, k, f, folds, parts) for k in STAT_KINDS} for s in STATS}
    rate_dev = {s: {k: rate_deviance(s, v, f) for k, v in d.items()} for s, d in rate_oof.items()}
    rate_kinds = {s: min(d, key=d.get) for s, d in rate_dev.items()}
    print(f"Rate models (CV deviance): {rate_kinds}")

    direct_oof = {k: oof_direct(k, f, folds, parts) for k in DIRECT_KINDS}
    direct_mae = {k: mae(v, f) for k, v in direct_oof.items()}
    direct_kind = min(direct_mae, key=direct_mae.get)

    candidates = {"per_stat": expected_score({s: rate_oof[s][rate_kinds[s]] for s in STATS}, tog_oof[tog_kind], f),
                  "direct": direct_oof[direct_kind]}
    base_oof = oof_baseline(f, folds)
    cv_mae = {**{c: mae(v, f) for c, v in candidates.items()}, "baseline": mae(base_oof, f)}
    cv_diff = {c: paired_diff(v, base_oof, actual) for c, v in candidates.items()}
    cv_pass = {c: cv_gate(v, base_oof, actual) for c, v in candidates.items()}
    for c in candidates:
        print(f"CV {c:<8} MAE {cv_mae[c]:.3f} vs baseline {cv_mae['baseline']:.3f}: diff {cv_diff[c][0]:+.3f} "
              f"(SE {cv_diff[c][1]:.3f}) -> {'pass' if cv_pass[c] else 'fail'}")

    # The one holdout look: fit on 2012-2021, score 2022-2026.
    ok = trainable(f)
    dev = f.index[ok & (f["season"] <= DEV_LAST)]
    hold = f.index[ok & f["season"].between(HOLDOUT_FIRST, HOLDOUT_LAST)]
    tog_m, rates_m, direct_m, sim_m, debut = fit_components(f, dev, tog_kind, rate_kinds, direct_kind, parts=parts)
    per_stat_model = FantasyModel(settings, tog_m, rates_m, sim_m, "per_stat", direct_m, debut,
                                  (FIRST_SEASON, DEV_LAST), "holdout",
                                  fit_ruck(f, dev, tog_kind, rate_kinds, parts) if ruck_adopted() else None)
    h = f.loc[hold]
    holdout_pred = {"per_stat": per_stat_model.expected(h)["expected_score"],
                    "direct": pd.Series(direct_m.predict(h), index=hold),
                    "baseline": baseline(f, hold, debut)}
    holdout_mae = {c: mae(v, f) for c, v in holdout_pred.items()}
    mode = choose(cv_mae, cv_pass, holdout_mae)
    print(f"Holdout MAE {holdout_mae} -> {mode}")

    today = date.today().isoformat()
    holdout_model = replace(per_stat_model, mode=mode,
                            version=f"fantasy:{mode}({FIRST_SEASON}-{DEV_LAST})-holdout-{today}")
    hp = holdout_model.predict(h, n_draws=HOLDOUT_DRAWS)
    rounds = h["season"].astype(str) + "-" + h["round_number"].astype(str)
    holdout_metrics = metrics(hp["expected_score"], h["fantasy_points"], rounds, hp["p10"], hp["p50"], hp["p90"])
    per_season = {int(s): metrics(hp.loc[idx, "expected_score"], h.loc[idx, "fantasy_points"], rounds.loc[idx],
                                  hp.loc[idx, "p10"], hp.loc[idx, "p50"], hp.loc[idx, "p90"])
                  for s, idx in h.groupby("season").groups.items()}
    previous = holdout_model.expected(with_previous_positions(f).loc[hold])["expected_score"]
    save(holdout_model, HOLDOUT_MODEL_PATH)

    # Final refit on every season for live use.
    all_rows = f.index[ok]
    last = int(f.loc[all_rows, "season"].max())
    tog_f, rates_f, direct_f, sim_f, debut_f = fit_components(f, all_rows, tog_kind, rate_kinds, direct_kind,
                                                            parts=parts)
    final = FantasyModel(settings, tog_f, rates_f, sim_f, mode, direct_f, debut_f, (FIRST_SEASON, last),
                         f"fantasy:{mode}({FIRST_SEASON}-{last})-{today}",
                         fit_ruck(f, all_rows, tog_kind, rate_kinds, parts) if ruck_adopted() else None)
    save(final, MODEL_PATH)

    report = {
        "trained": today, "holdout_looks": HOLDOUT_LOOKS,
        "look_note": "look 2: ranges (sigma, correlations, TOG pools) fitted out-of-fold",
        "validation_seasons": list(VALIDATION_SEASONS),
        "settings": vars(settings), "settings_table": settings_table,
        "tog": {"cv_mae": tog_mae, "kind": tog_kind},
        "rates": {"cv_deviance": rate_dev, "kinds": rate_kinds},
        "direct": {"cv_mae": direct_mae, "kind": direct_kind},
        "cv": {"mae": cv_mae, "paired_diff": {c: {"mean": d[0], "se": d[1]} for c, d in cv_diff.items()},
               "pass": cv_pass},
        "holdout": {"mae": holdout_mae, "mode": mode, "metrics": holdout_metrics, "per_season": per_season,
                    "by_status": breakdown(hp["expected_score"], h["fantasy_points"], status_labels(h)),
                    "by_experience": breakdown(hp["expected_score"], h["fantasy_points"],
                                               experience_bucket(h["games_played"])),
                    "per_stat_mae": {s: float(np.mean(np.abs(hp[s] - h[s]))) for s in STATS},
                    "lineups": {"named_positions_mae": holdout_metrics["mae"],
                                "previous_positions_mae": mae(previous, f)}},
        "note": "CBAs and kick-ins exist from 2021: only one CV season (2021) has them, so their value is mostly "
                "judged on the holdout.",
        "final_version": final.version,
    }
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    REPORT_PATH.write_text(json.dumps(report, indent=2, default=float))
    m = holdout_metrics
    print(f"Holdout ({mode}): MAE {m['mae']:.2f}, RMSE {m['rmse']:.2f}, bias {m['bias']:+.2f}, rank corr "
          f"{m['rank_corr']:.3f}, 10-90% coverage {m['coverage_10_90']:.1%}; previous positions MAE "
          f"{report['holdout']['lineups']['previous_positions_mae']:.2f}")
    print(f"Saved {MODEL_PATH.name} ({final.version}), {HOLDOUT_MODEL_PATH.name} and {REPORT_PATH.name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
