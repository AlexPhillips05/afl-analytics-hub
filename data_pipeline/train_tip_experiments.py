# data_pipeline/train_tip_experiments.py
"""List strength, travel and finals tested against the live tipping model (Elo + lineups). RUN ONCE.
Spec: docs/superpowers/specs/2027-01-01-tip-experiments-design.md

1. List strength and finals_k: walk-forward CV (validate 2014-2019, 2021), usual bar (2 SE on MAE, better bits).
2. Travel terms and home advantage in finals: one fit over 2002-2021 (|z| >= 2.5), then not worse in CV.
3. Everything that passed goes into one model, scored once on 2022+ (lineup look 3). Nothing passed: no look.
4. Adopted only: refit on every season and save data/tip_experiments_model.joblib (nothing reads it yet).

Usage (from the repo root, data_pipeline venv active):
    python data_pipeline/train_tip_experiments.py
"""
import dataclasses
import json
import sys
from collections.abc import Callable
from contextlib import closing
from datetime import date
from pathlib import Path

import pandas as pd

from db.connection import connect
from db.matches import read_matches
from db.player_matches import read_player_matches
from elo.tuned import STAGE_A_CONFIG, TUNED_CONFIG
from layer2.splits import DEV_LAST, scored_rows
from lineups.elo_link import match_lineup_diffs
from lineups.model import TRAIN_FIRST, LineupModel, fit_lineup
from lineups.model import load as load_lineup
from lineups.strength import match_strengths
from lineups.values import value_track
from tip_experiments.artifact import TipExperimentsModel, save
from tip_experiments.effects import (EFFECT_FIRST, TERMS, add_points, effect_passes, fit_effects, term_points)
from tip_experiments.frames import build_frame
from tip_experiments.gate import LIVE_KEY, by_phase, choose, grid_oof, holdout_if_passed, term_oof
from tip_experiments.gate import compare as gate_compare
from tip_experiments.list_strength import season_end_baselines, season_starts
from tip_experiments.travel import travel_terms

DATA_DIR = Path(__file__).resolve().parent / "data"
LINEUP_PATH = DATA_DIR / "lineup_model.joblib"
MODEL_PATH = DATA_DIR / "tip_experiments_model.joblib"
REPORT_PATH = DATA_DIR / "tip_experiments.json"
VALUE_FIRST = 2012
HOLDOUT_FIRST = DEV_LAST + 1
LOOKS_BEFORE = 2          # lineup holdout looks already used
LIST_GRID = [(g, c) for g in (0.0, 2.0, 4.0, 6.0, 8.0, 12.0) for c in (0.5, 0.6, 0.7, 0.8, 0.9)]
FINALS_GRID = [17.0, 26.0, 34.0, 50.0, 70.0]
LIST, FINALS = "list strength", "finals_k"

compare = gate_compare


def line(name: str, c: dict) -> str:
    return (f"  {name:<18} MAE {c['live']['mae']:.3f} -> {c['candidate']['mae']:.3f} ({c['mae_diff']:+.3f}, SE "
            f"{c['mae_se']:.3f}, z {c['z']:+.2f}); bits {c['live']['bits_per_game']:.4f} -> "
            f"{c['candidate']['bits_per_game']:.4f}; tipping {c['live']['tip_accuracy']:.1%} -> "
            f"{c['candidate']['tip_accuracy']:.1%}")


def evaluate(matches: list, games: pd.DataFrame, lineup: LineupModel,
             on_cv: Callable[[dict], None]) -> tuple[dict, TipExperimentsModel | None]:
    """The report, and the refitted model if adopted. `on_cv` gets the report so far before the holdout is scored."""
    latest = max(m.season for m in matches)
    pre, _ = value_track(games, lineup.settings.value, lineup.replacement)
    baselines = season_end_baselines(match_strengths(games, pre), lineup.settings.baseline_half_life)
    diffs = match_lineup_diffs(games, matches, lineup.settings, lineup.replacement)
    travel = travel_terms(matches)

    def frame_for(key, config=STAGE_A_CONFIG) -> pd.DataFrame:
        gamma, carryover, finals_k = key
        return build_frame(matches, dataclasses.replace(config, finals_k=finals_k),
                           season_starts(baselines, gamma, carryover), diffs, travel)

    live_frame = frame_for(LIVE_KEY)
    today = build_frame(matches, STAGE_A_CONFIG, None, diffs, travel)
    if not live_frame.equals(today):
        raise AssertionError("gamma 0, carryover 0.8, finals_k 34 must be exactly today's model")
    live_oof, _ = grid_oof({LIVE_KEY: live_frame})
    passed: list[str] = []
    report: dict = {"run_date": date.today().isoformat(), "live_key": LIVE_KEY}

    # ---- 1. List strength and finals_k: the usual bar ----
    grids = {LIST: [(g, c, LIVE_KEY[2]) for g, c in LIST_GRID],
             FINALS: [(LIVE_KEY[0], LIVE_KEY[1], k) for k in FINALS_GRID]}
    print("Walk-forward CV (validate 2014-2019 and 2021), against Elo + lineups")
    for name, keys in grids.items():
        oof, picks = grid_oof({k: frame_for(k) for k in keys})
        result = compare(oof, live_oof, live_frame)
        report[name] = {**result, "picks": {str(s): list(k) for s, k in picks.items()},
                        "by_phase": by_phase(oof, live_oof, live_frame)}
        print(line(name, result) + f" -> {'PASS' if result['usual_bar'] else 'FAIL'}")
        print(f"    chosen (gamma, carryover, finals_k): {picks}")
        for phase, p in report[name]["by_phase"].items():
            print(f"    {phase:<8}{p['games']:>5} games  MAE {p['mae_diff']:+.3f} (SE {p['mae_se']:.3f})  "
                  f"bits {p['bits_diff']:+.4f}")
        if result["usual_bar"]:
            passed.append(name)

    # ---- 2. Travel and finals home advantage: the long-run fit, then not worse in CV ----
    effects = fit_effects(live_frame, live_frame.index[scored_rows(live_frame, EFFECT_FIRST, DEV_LAST)])
    report["effects"] = {}
    print(f"\nEffects, {EFFECT_FIRST}-{DEV_LAST}, points of margin")
    for term in TERMS:
        e = effects[term]
        ok = effect_passes(term, e)
        check = compare(term_oof(live_frame, term), live_oof, live_frame) if ok else None
        report["effects"][term] = {"points": e.points, "se": e.se, "z": e.z, "games": e.games, "effect_pass": ok,
                                   "check": check}
        both = bool(ok and check["not_worse"])
        print(f"  {term:<18}{e.points:+8.3f} (SE {e.se:.3f}, z {e.z:+.2f}, {e.games} games) -> "
              f"{'PASS' if both else 'FAIL' if ok else 'too small to measure'}")
        if check is not None:
            print(line("  check", check))
        if both:
            passed.append(term)
    report["passed"] = list(passed)
    on_cv(dict(report))

    # ---- 3. One holdout look, only if something passed ----
    joint = [(g, c, k) for g, c in (LIST_GRID if LIST in passed else [LIVE_KEY[:2]])
             for k in (FINALS_GRID if FINALS in passed else [LIVE_KEY[2]])]
    terms = [t for t in TERMS if t in passed]

    def fitted(config, last):
        frames = {k: frame_for(k, config) for k in joint}
        key = choose(frames, TRAIN_FIRST, last)
        f = frames[key]
        fit = fit_lineup(f, f.index[scored_rows(f, TRAIN_FIRST, last)])
        return key, f, fit, fit_effects(f, f.index[scored_rows(f, EFFECT_FIRST, last)])

    held: dict = {}

    def score_holdout() -> dict:
        key, f, fit, eff = fitted(STAGE_A_CONFIG, DEV_LAST)
        rows = f.index[scored_rows(f, HOLDOUT_FIRST, latest)]
        margin, prob = add_points(fit, f.loc[rows], term_points(eff, terms, f.loc[rows]))
        live_fit = fit_lineup(live_frame, live_frame.index[scored_rows(live_frame, TRAIN_FIRST, DEV_LAST)])
        h = live_frame.loc[rows]
        new = pd.DataFrame({"margin": margin, "prob": prob}, index=rows)
        live = pd.DataFrame({"margin": live_fit.margin(h), "prob": live_fit.prob(h)}, index=rows)
        held.update(key=key, beta=fit.beta, effects={t: eff[t].points for t in terms})
        return {**compare(new, live, live_frame), "key": list(key), "effects": held["effects"],
                "tips_flipped": float(((new["prob"] >= 0.5) != (live["prob"] >= 0.5)).mean())}

    report["holdout"] = holdout_if_passed(passed, score_holdout)
    report["holdout_looks"] = LOOKS_BEFORE + bool(passed)
    report["adopted"] = bool(report["holdout"] and report["holdout"]["better"])
    if not passed:
        print("\nNothing passed: the holdout was not scored, no look used. KEEP the live model.")
        return report, None
    print(f"\nHoldout {HOLDOUT_FIRST}-{latest} (lineup look {report['holdout_looks']}): {', '.join(passed)}; settings "
          f"{held['key']}")
    print(line("all together", report["holdout"]))
    print(f"  tips flipped {report['holdout']['tips_flipped']:.1%}. "
          f"Verdict: {'ADOPT' if report['adopted'] else 'KEEP the live model'}")
    if not report["adopted"]:
        return report, None

    # ---- 4. Refit for live use ----
    key, _, fit, eff = fitted(TUNED_CONFIG, latest)
    model = TipExperimentsModel(*key, beta=fit.beta, effects={t: eff[t].points for t in terms},
                                holdout_key=held["key"], holdout_beta=held["beta"], holdout_effects=held["effects"],
                                passed=passed, adopted=True, trained_seasons=(TRAIN_FIRST, latest))
    report["live"] = dataclasses.asdict(model)
    return report, model


def main() -> int:
    if REPORT_PATH.exists():
        print(f"{REPORT_PATH} exists: this test has already been run, and a second run would be another look at the "
              "holdout.", file=sys.stderr)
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
