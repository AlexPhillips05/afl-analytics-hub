"""Refit the ladder's strength-offset sigma with lineup-adjusted tips (2022-2026), honest to each checkpoint.

Each checkpoint of the calibration backtest (Stage A Elo frozen, Stage A margin line) gets the lineup shift a live
tip would have had then:
- the next round: the sides that actually played;
- later games: expected lineups from the fantasy replay's chances of playing at that checkpoint, centred per round;
- the lineup model's holdout beta (fitted 2013-2021).

Sigma is chosen for each season on the other four (leave one season out), then three arms are scored at 10,000
runs: live today (lineups, sigma 110), the refit (lineups, the left-out sigma), and the reference (no lineups,
sigma 110).
Gate (preset): adopt if refit − live has z <= -2, per-row differences clustered by club-season. This is ladder
look 2 on 2022-2026. Spec: docs/superpowers/specs/2026-12-23-ladder-sigma-lineups-design.md.

Usage (from the repo root, data_pipeline venv active):
    python data_pipeline/calibrate_ladder_lineups.py
"""
import json
import sys
from collections import Counter
from contextlib import closing
from dataclasses import asdict
from datetime import date
from pathlib import Path

from calibrate_ladder import holdout_runs, preseason_summary, stage_a_margin
from db.connection import connect
from db.ladder import read_fantasy_backtest_rows
from db.matches import read_matches
from db.player_matches import read_player_matches
from elo.tuned import STAGE_A_CONFIG
from ladder.backtest import backtest_checkpoints, final_places, mean_totals
from ladder.calibration import SIGMA0, SIGMA_K, stage_sigma
from ladder.fitting import fit_curve, reliability, score_row
from ladder.lineup_checkpoints import (asof_inputs, checkpoint_adjustments, club_chances, remaining_games,
                                       with_lineups)
from ladder.lineup_gate import club_loss_rows, loso_fits, paired_test
from ladder.simulate import SIMULATIONS, simulate
from ladder.standings import finals_spots
from lineups.model import load as load_lineup_model
from lineups.run import LINEUP_PATH, VALUE_FIRST

DATA = Path(__file__).resolve().parent / "data"
REPORT_PATH = DATA / "ladder_lineup_calibration.json"
SEASONS = [2022, 2023, 2024, 2025, 2026]
MIN_Z = -2.0
HOLDOUT_LOOKS = 2


def fantasy_after_round(cp) -> int:
    return -1 if cp.after_round is None else cp.after_round


def lineup_checkpoint(cp, games, fantasy, model, margin):
    rows = fantasy[(fantasy["season"] == cp.season) & (fantasy["after_round"] == fantasy_after_round(cp))]
    chances = club_chances(rows, remaining_games(cp)) if len(rows) else None
    inputs = asof_inputs(games, cp, model.settings, model.replacement, model.holdout_beta, chances)
    adjustments, counts = checkpoint_adjustments(cp, inputs)
    return with_lineups(cp, adjustments, margin), counts


def arm_rows(points, places, totals, slope, sigma_of_season):
    """10,000-run projections per checkpoint at each season's sigma curve -> per-club loss rows."""
    out = []
    for season, cps in points.items():
        spots = finals_spots(season)
        for cp in cps:
            projections = simulate(cp.played, cp.remaining, cp.teams, spots, totals[season - 1],
                                   simulations=SIMULATIONS, sigma=sigma_of_season[season](cp.share_remaining),
                                   slope=slope)
            out += club_loss_rows(season, cp.after_round, projections, places[season], spots)
    return out


def _flat(sigma0, k):
    return lambda f: stage_sigma(f, sigma0, k)


def main() -> int:
    with closing(connect()) as conn:
        matches = read_matches(conn)
        games = read_player_matches(conn)
        fantasy = read_fantasy_backtest_rows(conn, SEASONS)
    games = games[games["season"] >= VALUE_FIRST].reset_index(drop=True)
    model = load_lineup_model(LINEUP_PATH)
    margin = stage_a_margin(matches)
    totals = mean_totals(matches)
    by_season = {}
    for m in matches:
        by_season.setdefault(m.season, []).append(m)
    places = {s: final_places(by_season[s]) for s in SEASONS}
    print(f"Margin line (Stage A): {margin}; lineup holdout beta {model.holdout_beta:.3f}")

    plain = backtest_checkpoints(matches, STAGE_A_CONFIG, set(SEASONS), margin)
    lined, counts = {}, Counter()
    for season in SEASONS:
        lined[season] = []
        for cp in plain[season]:
            new, c = lineup_checkpoint(cp, games, fantasy, model, margin)
            lined[season].append(new)
            counts += c
        print(f"  lineups {season}: {len(lined[season])} checkpoints")
    print(f"Sides by source: {dict(counts)}")

    rows = {s: [score_row(cp, places[s], finals_spots(s), totals[s - 1], margin.elo_coef) for cp in lined[s]]
            for s in SEASONS}
    fits = loso_fits(rows)
    live = {s: _flat(SIGMA0, SIGMA_K) for s in SEASONS}
    refit = {s: _flat(fits[s].sigma0, fits[s].k) for s in SEASONS}

    arm1 = arm_rows(lined, places, totals, margin.elo_coef, live)
    arm2 = arm_rows(lined, places, totals, margin.elo_coef, refit)
    arm3 = arm_rows(plain, places, totals, margin.elo_coef, live)
    gate = paired_test(arm1, arm2)
    lineups_effect = paired_test(arm3, arm1)
    adopt = gate["z"] <= MIN_Z
    final = fit_curve([r for s in SEASONS for r in rows[s]])

    reliab, pre = {}, {}
    for name, points, sig in (("live", lined, live), ("refit", lined, refit), ("reference", plain, live)):
        fin, top, ps = [], [], []
        for s in SEASONS:
            f, t, p = holdout_runs({s: points[s]}, places, totals, margin, sig[s])
            fin, top, ps = fin + f, top + t, ps + p
        reliab[name] = {"finals": reliability(fin), "top4": reliability(top)}
        pre[name] = preseason_summary(ps)

    report = {
        "date": date.today().isoformat(), "seasons": SEASONS, "holdout_looks": HOLDOUT_LOOKS,
        "lineup_holdout_beta": model.holdout_beta, "margin_line": asdict(margin), "side_counts": dict(counts),
        "loso_fits": {str(s): asdict(f) for s, f in fits.items()},
        "arms": {"live": gate["mean_a"], "refit": gate["mean_b"], "reference": lineups_effect["mean_a"]},
        "gate_refit_vs_live": gate, "lineups_live_vs_reference": lineups_effect, "min_z": MIN_Z,
        "verdict": "ADOPT" if adopt else "KEEP SIGMA 110",
        "final_fit_all_seasons": asdict(final), "reliability": reliab, "preseason_top5": pre,
    }
    DATA.mkdir(exist_ok=True)
    REPORT_PATH.write_text(json.dumps(report, indent=2))

    for s, f in fits.items():
        print(f"  left out {s}: sigma0 {f.sigma0}, k {f.k}")
    print(f"Loss per row: live {gate['mean_a']:.4f}, refit {gate['mean_b']:.4f}, "
          f"reference (no lineups) {lineups_effect['mean_a']:.4f}")
    print(f"Refit vs live: {gate['diff']:+.4f} (SE {gate['se']:.4f}, z {gate['z']:.2f}, {gate['clusters']} clusters)"
          f" -> {report['verdict']}")
    print(f"Lineups (live vs reference): {lineups_effect['diff']:+.4f} (z {lineups_effect['z']:.2f})")
    for name, summary in pre.items():
        print(f"  pre-season top five ({name}): top 10 {summary['projected_top10']:.0%} projected vs "
              f"{summary['actual_top10']:.0%} actual")
    if adopt:
        print(f"For ladder/calibration.py: SIGMA0 = {float(final.sigma0)}, SIGMA_K = {final.k}")
    print(f"Report: {REPORT_PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
