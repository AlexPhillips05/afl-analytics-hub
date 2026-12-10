"""Fit the ladder projection's strength-offset size by backtesting projections at every round of past seasons.

At each checkpoint of 2010-2026 (pre-season, then after each home-and-away round) the ladder is projected from what
the model knew then (STAGE_A_CONFIG Elo, Elo-baseline margin trained on 2010-2021) and scored against how the season
finished: log loss on each club's finals and top-4 chances. sigma(f) = sigma0 * f ** k is fitted on 2010-2021
(excluding 2016 Essendon and 2020 COVID), checked once on 2022-2026, then refitted on all of them for live use.
Copy the printed constants into ladder/calibration.py. Takes several minutes.

Usage (from the repo root, data_pipeline venv active):
    python data_pipeline/calibrate_ladder.py
"""
import json
import sys
from contextlib import closing
from dataclasses import asdict
from datetime import date
from pathlib import Path

from db.connection import connect
from db.matches import read_matches
from elo.history import build_history
from elo.tuned import STAGE_A_CONFIG
from ladder.backtest import MarginLine, backtest_checkpoints, final_places, mean_totals
from ladder.calibration import stage_sigma
from ladder.fitting import band_of, band_optima, fit_curve, mean_loss, reliability, score_row, top_rated
from ladder.simulate import simulate
from ladder.standings import finals_spots
from layer2.artifact import load
from layer2.estimators import ELO_COLUMNS, elo_baseline, model_inputs
from layer2.splits import scored_rows

DATA = Path(__file__).resolve().parent / "data"
MODEL_PATH = DATA / "layer2_model.joblib"
REPORT_PATH = DATA / "ladder_calibration.json"
EXCLUDED = {2016, 2020}
FIT_SEASONS = [s for s in range(2010, 2022) if s not in EXCLUDED]
HOLDOUT_SEASONS = list(range(2022, 2027))


def stage_a_margin(matches) -> MarginLine:
    history = build_history(matches, STAGE_A_CONFIG)
    history["elo_diff"] = history["home_rating_pre"] - history["away_rating_pre"]
    history["vai_diff"] = history["home_vai"] - history["away_vai"]
    train = scored_rows(history, 2010, 2021)
    model = elo_baseline().fit(model_inputs(history[train], "baseline"),
                               (history["home_score"] - history["away_score"])[train])
    coef = dict(zip(ELO_COLUMNS, model.coef_))
    return MarginLine(float(model.intercept_), float(coef["elo_diff"]), float(coef["vai_diff"]))


def live_slope() -> float:
    model = load(MODEL_PATH)
    if model.kind != "baseline":
        raise SystemExit(f"Live margin model is {model.kind}, not the Elo baseline: no single elo_diff slope")
    return float(model.estimator.coef_[model.feature_names.index("elo_diff")])


def holdout_runs(checkpoints, places, totals, margin, sigma_of):
    """10,000-run projections per checkpoint at sigma_of(f): reliability pairs and the pre-season top-five check."""
    finals_pairs, top4_pairs, preseason = [], [], []
    for season, points in checkpoints.items():
        spots = finals_spots(season)
        for cp in points:
            projections = simulate(cp.played, cp.remaining, cp.teams, spots, totals[season - 1],
                                   sigma=sigma_of(cp.share_remaining), slope=margin.elo_coef)
            for p in projections:
                place = places[season][p.team]
                finals_pairs.append((p.finals, place < spots))
                top4_pairs.append((p.top4, place < 4))
            if cp.after_round is None:
                by_team = {p.team: p for p in projections}
                for team in top_rated(cp.ratings):
                    place = places[season][team]
                    shares = by_team[team].positions
                    preseason.append({"season": season, "team": team, "place": place + 1,
                                      "top8": sum(shares[:8]), "top10": sum(shares[:10]),
                                      "made_top8": place < 8, "made_top10": place < 10})
    return finals_pairs, top4_pairs, preseason


def preseason_summary(rows):
    n = len(rows)
    return {"clubs": n,
            "projected_top8": sum(r["top8"] for r in rows) / n, "actual_top8": sum(r["made_top8"] for r in rows) / n,
            "projected_top10": sum(r["top10"] for r in rows) / n, "actual_top10": sum(r["made_top10"] for r in rows) / n}


def main() -> int:
    with closing(connect()) as conn:
        matches = read_matches(conn)
    margin = stage_a_margin(matches)
    totals = mean_totals(matches)
    by_season = {}
    for m in matches:
        by_season.setdefault(m.season, []).append(m)
    seasons = set(FIT_SEASONS + HOLDOUT_SEASONS)
    places = {s: final_places(by_season[s]) for s in seasons}
    print(f"Margin line (Stage A, 2010-2021): {margin}")

    checkpoints = backtest_checkpoints(matches, STAGE_A_CONFIG, seasons, margin)
    rows = {}
    for season in sorted(seasons):
        rows[season] = [score_row(cp, places[season], finals_spots(season), totals[season - 1], margin.elo_coef)
                        for cp in checkpoints[season]]
        print(f"  scored {season}: {len(rows[season])} checkpoints")
    fit_rows = [r for s in FIT_SEASONS for r in rows[s]]
    hold_rows = [r for s in HOLDOUT_SEASONS for r in rows[s]]

    bands = band_optima(fit_rows)
    curve = fit_curve(fit_rows)
    fitted = lambda f: stage_sigma(f, curve.sigma0, curve.k)  # noqa: E731
    holdout = {"fixed_strength_loss": mean_loss(hold_rows, lambda f: 0.0), "curve_loss": mean_loss(hold_rows, fitted),
               "bands_fixed_strength_vs_curve": [
                   {"band": b.band, "fixed_strength": b.loss_at_zero,
                    "curve": mean_loss([r for r in hold_rows if band_of(r.share_remaining) == b.band], fitted),
                    "best_sigma": b.best_sigma, "best_loss": b.loss} for b in band_optima(hold_rows)]}
    adopt = holdout["curve_loss"] < holdout["fixed_strength_loss"]

    hold_points = {s: checkpoints[s] for s in HOLDOUT_SEASONS}
    fin0, top0, pre0 = holdout_runs(hold_points, places, totals, margin, lambda f: 0.0)
    fin1, top1, pre1 = holdout_runs(hold_points, places, totals, margin, fitted)
    all_points = {s: checkpoints[s] for s in sorted(seasons)}
    _, _, pre_all = holdout_runs({s: [cp for cp in all_points[s] if cp.after_round is None] for s in all_points},
                                 places, totals, margin, fitted)

    refit = fit_curve(fit_rows + hold_rows)
    slope = live_slope()
    report = {
        "date": date.today().isoformat(), "fit_seasons": FIT_SEASONS, "holdout_seasons": HOLDOUT_SEASONS,
        "margin_line": asdict(margin), "fit_bands": [asdict(b) for b in bands], "fit_curve": asdict(curve),
        "holdout": holdout, "verdict": "ADOPT" if adopt else "KEEP FIXED STRENGTH",
        "holdout_reliability": {"finals_fixed_strength": reliability(fin0), "finals_curve": reliability(fin1),
                                "top4_fixed_strength": reliability(top0), "top4_curve": reliability(top1)},
        "holdout_preseason_top5": {"fixed_strength": preseason_summary(pre0), "curve": preseason_summary(pre1)},
        "all_seasons_preseason_top5_curve": preseason_summary(pre_all),
        "refit_curve": asdict(refit), "live_margin_slope": slope,
    }
    DATA.mkdir(exist_ok=True)
    REPORT_PATH.write_text(json.dumps(report, indent=2))

    print("Fit bands (season stage: best sigma, loss vs fixed strength):")
    for b in bands:
        print(f"  band {b.band}: {b.checkpoints} checkpoints, best sigma {b.best_sigma}, "
              f"loss {b.loss:.4f} vs {b.loss_at_zero:.4f}")
    print(f"Fit curve: sigma0 {curve.sigma0}, k {curve.k}, loss {curve.loss:.4f}")
    print(f"Holdout 2022-2026: loss {holdout['curve_loss']:.4f} (curve) vs {holdout['fixed_strength_loss']:.4f} (fixed strength)"
          f" -> {report['verdict']}")
    for name, summary in report["holdout_preseason_top5"].items():
        print(f"  pre-season top five ({name}): top 10 {summary['projected_top10']:.0%} projected vs "
              f"{summary['actual_top10']:.0%} actual; top 8 {summary['projected_top8']:.0%} vs "
              f"{summary['actual_top8']:.0%}")
    s = report["all_seasons_preseason_top5_curve"]
    print(f"  all seasons, curve: top 10 {s['projected_top10']:.0%} vs {s['actual_top10']:.0%}; "
          f"top 8 {s['projected_top8']:.0%} vs {s['actual_top8']:.0%}")
    print(f"Refit 2010-2026: sigma0 {refit.sigma0}, k {refit.k} (fit-season values {curve.sigma0}, {curve.k})")
    print(f"For ladder/calibration.py: SIGMA0 = {float(refit.sigma0)}, SIGMA_K = {refit.k}, "
          f"MARGIN_SLOPE = {slope:.5f}")
    print(f"Report: {REPORT_PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
