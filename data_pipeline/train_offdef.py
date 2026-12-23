# data_pipeline/train_offdef.py
"""Attack/defence ratings blended with Elo + lineups: evaluate honestly, then refit and save
(data/offdef_model.joblib, data/offdef_report.json). Spec: docs/superpowers/specs/2026-12-23-offdef-ratings-design.md

1. Stage A Elo, lineup_diff with the adopted lineup settings (data/lineup_model.joblib).
2. Walk-forward CV (lineup folds: validate 2014-2019, 2021; train from 2013). Per fold, variants A (scores) and B
   (+ inside 50s) are tuned on 2010..season-1; margin = linear on elo_diff, vai_diff, lineup_diff (+ od_margin);
   probability = Elo logistic on the gap shifted by beta (lineups) and by the blend's margin change in Elo points
   (baseline points per Elo).
3. B is chosen only if it beats A's CV MAE by >= MIN_Z SE. Gate vs the baseline (Elo + lineups): CV MAE diff
   < -MIN_Z SE and better bits; then the 2022+ holdout, scored once only if CV passed: MAE lower and bits higher.
4. Refit on all seasons (TUNED_CONFIG Elo) and save, adopted or not.

Usage (from the repo root, data_pipeline venv active; after load_team_stats.py and load_player_matches.py; ~4 min):
    python data_pipeline/train_offdef.py
"""
import json
import sys
import time
from contextlib import closing
from dataclasses import asdict
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

from db.connection import connect
from db.matches import read_matches
from db.player_matches import read_player_matches
from db.team_stats import read_team_stats
from elo.history import build_history
from elo.tuned import STAGE_A_CONFIG, TUNED_CONFIG
from layer2.calibration import fit_scale, win_prob
from layer2.evaluate import MIN_Z, TARGET, paired_mae_diff, score
from layer2.splits import DEV_LAST, scored_rows
from lineups.model import TRAIN_FIRST, build_lineup_diff, folds
from lineups.model import load as load_lineup_model
from offdef.artifact import OffDefModel, save
from offdef.blend import BASELINE_COLUMNS, OFFDEF_COLUMNS, fit_blend, shifted_prob
from offdef.config import OffDefConfig
from offdef.engine import OffDefEngine
from offdef.tuning import GRIDS_A, GRIDS_B, tune

DATA_DIR = Path(__file__).resolve().parent / "data"
MODEL_PATH = DATA_DIR / "offdef_model.joblib"
REPORT_PATH = DATA_DIR / "offdef_report.json"
LINEUP_MODEL_PATH = DATA_DIR / "lineup_model.joblib"
TUNE_FIRST = 2010
VALUE_FIRST = 2012
HOLDOUT_FIRST = DEV_LAST + 1
HOLDOUT_LOOKS = 1   # times the 2022+ holdout has informed an attack/defence decision (also lineup look 3)
VARIANTS = {"A": (GRIDS_A, OffDefConfig()), "B": (GRIDS_B, OffDefConfig(w_shots=0.55, w_i50=0.10))}
PHASES = [("R0-5", 0, 5), ("R6-12", 6, 12), ("R13-18", 13, 18), ("R19+", 19, 99)]


def elo_frame(matches, config) -> pd.DataFrame:
    h = build_history(matches, config)
    h["elo_diff"] = h["home_rating_pre"] - h["away_rating_pre"]
    h["vai_diff"] = h["home_vai"] - h["away_vai"]
    h[TARGET] = h["home_score"] - h["away_score"]
    h["result"] = np.where(h[TARGET] > 0, 1.0, np.where(h[TARGET] < 0, 0.0, 0.5))
    return h


def i50_map(team_stats: pd.DataFrame) -> dict[str, tuple[float | None, float | None]]:
    out: dict[str, list] = {}
    for mid, is_home, i50 in zip(team_stats["match_id"], team_stats["is_home"], team_stats["inside_50s"]):
        pair = out.setdefault(mid, [None, None])
        pair[0 if is_home else 1] = None if pd.isna(i50) else float(i50)
    return {k: (v[0], v[1]) for k, v in out.items()}


def with_od(frame: pd.DataFrame, matches, stats, config: OffDefConfig) -> tuple[pd.DataFrame, int]:
    od = OffDefEngine(config).process_matches(matches, stats).set_index("match_id")
    out = frame.assign(od_margin=frame["match_id"].map(od["od_margin"]).to_numpy())
    return out, int(od["used_fallback"].sum())


def scores(margin, prob, frame) -> dict:
    return score(pd.Series(np.asarray(margin), index=frame.index), np.asarray(prob), frame)


def bits_series(prob, frame) -> pd.Series:
    m = frame[TARGET].to_numpy()
    p = np.clip(np.asarray(prob), 1e-12, 1 - 1e-12)
    b = np.where(m == 0, 1 + 0.5 * np.log2(p * (1 - p)), np.where(m > 0, 1 + np.log2(p), 1 + np.log2(1 - p)))
    return pd.Series(b, index=frame.index)


def table(rows: dict[str, dict]) -> str:
    lines = [f"  {'model':<16}{'games':>7}{'MAE':>9}{'tipping':>10}{'bits/game':>11}"]
    for name, s in rows.items():
        lines.append(f"  {name:<16}{s['games']:>7}{s['mae']:>9.3f}{s['tip_accuracy']:>10.4f}{s['bits_per_game']:>11.4f}")
    return "\n".join(lines)


def phase_of(frame: pd.DataFrame) -> pd.Series:
    out = pd.Series("finals", index=frame.index)
    for name, lo, hi in PHASES:
        out[(~frame["is_final"]) & frame["round_number"].between(lo, hi)] = name
    return out


def run_cv(matches, stats, frame, fold_list) -> tuple[pd.DataFrame, dict]:
    """Out-of-fold margins/probs for the baseline and each variant (incl. each variant alone); per-fold notes."""
    parts, notes = [], {v: [] for v in VARIANTS}
    for season, train, val in fold_list:
        base = fit_blend(frame, train, BASELINE_COLUMNS)
        v_frame = frame.loc[val]
        part = pd.DataFrame({"base_margin": base.margin(v_frame), "base_prob": base.prob(v_frame)}, index=val)
        for name, (grids, start) in VARIANTS.items():
            t0 = time.time()
            result = tune(matches, stats if name == "B" else None, start, grids, TUNE_FIRST, season - 1)
            f, fallback = with_od(frame, matches, stats if name == "B" else None, result.best_config)
            blend = fit_blend(f, train, OFFDEF_COLUMNS)
            alone = fit_blend(f, train, ("od_margin",))
            s = fit_scale(alone.margin(f.loc[train]), f.loc[train, "result"])
            fv = f.loc[val]
            part[f"{name}_margin"], part[f"{name}_prob"] = blend.margin(fv), shifted_prob(base, blend, fv)
            part[f"{name}_alone_margin"] = alone.margin(fv)
            part[f"{name}_alone_prob"] = win_prob(alone.margin(fv), s)
            part[f"{name}_od"] = fv["od_margin"].to_numpy()
            notes[name].append({"season": season, "config": asdict(result.best_config), "gamma": blend.gamma,
                                "beta": blend.beta, "at_grid_edge": list(result.at_grid_edge),
                                "fallback_games": fallback, "seconds": round(time.time() - t0)})
            print(f"  {season} {name}: gamma {blend.gamma:.2f}, edge {list(result.at_grid_edge)}, "
                  f"{time.time() - t0:.0f}s", flush=True)
        parts.append(part)
    return pd.concat(parts), notes


def main() -> int:
    started = time.time()
    with closing(connect()) as conn:  # db functions manage their own transactions
        matches, games, team_stats = read_matches(conn), read_player_matches(conn), read_team_stats(conn)
    if games.empty or team_stats.empty:
        print("Need player_matches and team_match_stats: run load_player_matches.py and load_team_stats.py.",
              file=sys.stderr)
        return 1
    latest = max(m.season for m in matches)
    lineup = load_lineup_model(LINEUP_MODEL_PATH)
    games = games[games["season"] >= VALUE_FIRST].reset_index(drop=True)
    stats = i50_map(team_stats)

    # ---- 1-2. CV (Stage A Elo) ----
    hist = elo_frame(matches, STAGE_A_CONFIG)
    frame = hist.assign(lineup_diff=build_lineup_diff(games, hist, lineup.settings, lineup.replacement))
    fold_list = folds(frame)
    print(f"Walk-forward CV (validate {fold_list[0][0]}-{fold_list[-1][0]}, excl. 2020; blend from {TRAIN_FIRST}, "
          f"tuning from {TUNE_FIRST})")
    oof, notes = run_cv(matches, stats, frame, fold_list)
    val = frame.loc[oof.index]
    cv = {"elo + lineups": scores(oof["base_margin"], oof["base_prob"], val)}
    for name in VARIANTS:
        cv[f"{name}: blend"] = scores(oof[f"{name}_margin"], oof[f"{name}_prob"], val)
        cv[f"{name}: alone"] = scores(oof[f"{name}_alone_margin"], oof[f"{name}_alone_prob"], val)
    print(table(cv))

    b_vs_a, b_vs_a_se = paired_mae_diff(oof["B_margin"], oof["A_margin"], frame)
    chosen = "B" if b_vs_a < -MIN_Z * b_vs_a_se else "A"
    diff, se = paired_mae_diff(oof[f"{chosen}_margin"], oof["base_margin"], frame)
    bits_diff = cv[f"{chosen}: blend"]["bits_per_game"] - cv["elo + lineups"]["bits_per_game"]
    cv_pass = bool(diff < -MIN_Z * se and bits_diff > 0)
    print(f"  B vs A MAE {b_vs_a:+.3f} (SE {b_vs_a_se:.3f}) -> variant {chosen}")
    print(f"  {chosen} vs Elo + lineups: MAE {diff:+.3f} (SE {se:.3f}, z {diff / se:+.2f}), bits {bits_diff:+.4f}. "
          f"CV gate: {'PASS' if cv_pass else 'FAIL'}\n")

    phase = phase_of(val)
    d_bits = bits_series(oof[f"{chosen}_prob"], val) - bits_series(oof["base_prob"], val)
    d_ae = (oof[f"{chosen}_margin"] - val[TARGET]).abs() - (oof["base_margin"] - val[TARGET]).abs()
    by_phase = {p: {"games": int((phase == p).sum()), "bits_diff_per_game": float(d_bits[phase == p].mean()),
                    "mae_diff": float(d_ae[phase == p].mean())} for p in [*(n for n, _, _ in PHASES), "finals"]}
    correlation = {n: float(np.corrcoef(oof[f"{n}_od"], oof["base_margin"])[0, 1]) for n in VARIANTS}
    cv_flips = float(np.mean((oof[f"{chosen}_prob"] >= 0.5) != (oof["base_prob"] >= 0.5)))
    print(f"  by phase ({chosen} - baseline): {json.dumps(by_phase)}")
    print(f"  corr(od_margin, baseline margin): {correlation}; CV tips flipped {cv_flips:.1%}\n")

    # ---- 3. Holdout, scored once, only if CV passed ----
    grids, start = VARIANTS[chosen]
    chosen_stats = stats if chosen == "B" else None
    holdout, holdout_pass, holdout_flips = None, False, None
    hold_result = tune(matches, chosen_stats, start, grids, TUNE_FIRST, DEV_LAST)
    hf, _ = with_od(frame, matches, chosen_stats, hold_result.best_config)
    train = scored_rows(hf, TRAIN_FIRST, DEV_LAST)
    hold_blend = fit_blend(hf, train, OFFDEF_COLUMNS)
    base_h = fit_blend(hf, train, BASELINE_COLUMNS)
    if cv_pass:
        hold = hf[scored_rows(hf, HOLDOUT_FIRST, latest)]
        holdout = {"elo + lineups": scores(base_h.margin(hold), base_h.prob(hold), hold),
                   f"{chosen}: blend": scores(hold_blend.margin(hold), shifted_prob(base_h, hold_blend, hold), hold)}
        holdout_pass = bool(holdout[f"{chosen}: blend"]["mae"] < holdout["elo + lineups"]["mae"]
                            and holdout[f"{chosen}: blend"]["bits_per_game"] > holdout["elo + lineups"]["bits_per_game"])
        holdout_flips = float(np.mean((shifted_prob(base_h, hold_blend, hold) >= 0.5) != (base_h.prob(hold) >= 0.5)))
        print(f"Holdout {HOLDOUT_FIRST}-{latest} (attack/defence look {HOLDOUT_LOOKS}; lineup look 3); "
              f"gamma {hold_blend.gamma:.3f}")
        print(table(holdout))
        print(f"  tips flipped: {holdout_flips:.1%}. Holdout gate: {'PASS' if holdout_pass else 'FAIL'}\n")
    else:
        print("Holdout not scored (CV gate failed): no look used.\n")

    # ---- 4. Refit for live use (TUNED_CONFIG Elo), saved either way ----
    live_result = tune(matches, chosen_stats, start, grids, TUNE_FIRST, latest)
    live_hist = elo_frame(matches, TUNED_CONFIG)
    live = live_hist.assign(lineup_diff=build_lineup_diff(games, live_hist, lineup.settings, lineup.replacement))
    live, _ = with_od(live, matches, chosen_stats, live_result.best_config)
    live_rows = scored_rows(live, TRAIN_FIRST, latest)
    fit = fit_blend(live, live_rows, OFFDEF_COLUMNS)
    base = fit_blend(live, live_rows, BASELINE_COLUMNS)
    adopted = bool(cv_pass and holdout_pass)
    save(OffDefModel(variant=chosen, config=live_result.best_config, blend_beta=fit.beta, gamma=fit.gamma,
                     coefficients={c: fit.coef(c) for c in OFFDEF_COLUMNS}, intercept=float(fit.estimator.intercept_),
                     baseline_coefficients={c: base.coef(c) for c in BASELINE_COLUMNS},
                     baseline_intercept=float(base.estimator.intercept_),
                     holdout_config=hold_result.best_config, holdout_gamma=hold_blend.gamma, adopted=adopted,
                     trained_seasons=(TRAIN_FIRST, latest)), MODEL_PATH)
    print(f"Verdict: {'ADOPT' if adopted else 'KEEP ELO + LINEUPS'} (variant {chosen}; live gamma {fit.gamma:.3f}). "
          f"Saved {MODEL_PATH} ({time.time() - started:.0f}s)")

    REPORT_PATH.write_text(json.dumps({
        "run_date": date.today().isoformat(), "chosen_variant": chosen, "b_vs_a_mae_diff": b_vs_a,
        "b_vs_a_mae_se": b_vs_a_se, "cv": cv, "cv_mae_diff": diff, "cv_mae_se": se, "cv_bits_diff": bits_diff,
        "cv_pass": cv_pass, "cv_by_phase": by_phase, "cv_correlation_with_baseline": correlation,
        "cv_flips": cv_flips, "folds": notes, "holdout": holdout, "holdout_looks": HOLDOUT_LOOKS if cv_pass else 0,
        "holdout_pass": holdout_pass, "holdout_flips": holdout_flips,
        "holdout_config": asdict(hold_result.best_config), "holdout_gamma": hold_blend.gamma,
        "live_config": asdict(live_result.best_config), "live_gamma": fit.gamma, "live_blend_beta": fit.beta,
        "live_baseline_coefficients": {c: base.coef(c) for c in BASELINE_COLUMNS},
        "live_at_grid_edge": list(live_result.at_grid_edge), "adopted": adopted,
    }, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
