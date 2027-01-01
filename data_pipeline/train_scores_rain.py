# data_pipeline/train_scores_rain.py
"""Does rain on the day improve the predicted totals? RUN ONCE.
Spec: docs/superpowers/specs/2027-01-01-rain-in-scores-design.md

The base totals are rebuilt from the settings train_scores.py stored (nothing is re-tuned) and must reproduce its MAE,
or nothing is tested. Then a share is taken off the total of wet (5mm+) and very wet (15mm+) games (scores/rain.py):

1. Walk-forward (validate 2014-2019, 2021; cuts fitted on 2012..season-1): MAE on wet games better by 2 SE.
2. Only if 1 passes, 2022+ once (totals look 2, cuts fitted to 2021): MAE on wet games lower, mean error nearer zero.

Writes data/scores_rain.json (the walk-forward result before 2022+ is scored). The test changes no model and no stored tip.

Usage (from the repo root, data_pipeline venv active):
    python data_pipeline/train_scores_rain.py
    python data_pipeline/train_scores_rain.py --save-model    # put an adopted result's cuts in data/scores_model.joblib
"""
import json
import sys
from collections.abc import Callable, Mapping
from contextlib import closing
from datetime import date

import pandas as pd

from db.connection import connect
from db.matches import read_matches
from db.weather import read_match_weather
from layer2.splits import DEV_LAST, VALIDATION_SEASONS, scored_rows
from offdef.config import OffDefConfig
from scores.artifact import load, save
from scores.rain import apply_cuts, fit_cuts, rain_bands
from scores.totals import Totals, TotalsFit
from train_scores import DATA_DIR, HOLDOUT_FIRST, MODEL_PATH, paired, show
from train_scores import REPORT_PATH as TOTALS_REPORT_PATH
from weather.wet import BANDS

REPORT_PATH = DATA_DIR / "scores_rain.json"
RAIN_FIRST = 2012       # observed weather starts here
TOTALS_LOOK = 2


class BaseMismatch(Exception):
    """The rebuilt base totals aren't the ones train_scores.py tested."""


def stored_fit(row: Mapping) -> TotalsFit:
    """A fold's settings as train_scores.py wrote them."""
    config = {**row["config"], "season_scale": tuple((int(s), float(x)) for s, x in row["config"]["season_scale"])}
    return TotalsFit(OffDefConfig(**config), float(row["b"]), float(row.get("naive_half_life", 100.0)), ())


def base_frame(fit: TotalsFit, matches: list, rain: pd.Series) -> pd.DataFrame:
    """Every match: season, home/away team, base total, actual total and the day's rain (`rain` by match_id)."""
    f = Totals(fit, matches).frame
    return f.assign(base=f["total"], rain_mm=f["match_id"].map(rain).astype(float))


def check_base(frame: pd.DataFrame, stored: Mapping, name: str) -> None:
    mae, n = float((frame["base"] - frame["actual"]).abs().mean()), len(frame)
    if n != stored["games"] or abs(mae - stored["a"]) > 1e-6:
        raise BaseMismatch(f"{name}: base totals give MAE {mae:.4f} on {n} games, but scores.json has "
                           f"{stored['a']:.4f} on {stored['games']}")


def compare(scored: pd.DataFrame) -> dict:
    """scored (season, base, actual, rain_mm, adjusted, placebo) -> the wet-game test and what is only reported."""
    bands = rain_bands(scored["rain_mm"])
    wet, dry = bands.notna(), bands.isna() & scored["rain_mm"].notna()
    before = (scored["base"] - scored["actual"]).abs()
    after = (scored["adjusted"] - scored["actual"]).abs()
    placebo = (scored["placebo"] - scored["actual"]).abs()

    def mean_error(column: str, rows: pd.Series) -> float:
        return float((scored["actual"] - scored[column])[rows].mean())

    return {"wet_games": {**paired(after[wet], before[wet]), "mean_error_before": mean_error("base", wet),
                          "mean_error_after": mean_error("adjusted", wet)},
            "all_games": paired(after, before),
            "placebo_dry": paired(placebo[dry], before[dry]),
            "dry_mean_error": mean_error("base", dry),
            "by_band": {b: {"games": int((bands == b).sum()), "before": float(before[bands == b].mean()),
                            "after": float(after[bands == b].mean()), "mean_error_before": mean_error("base", bands == b),
                            "mean_error_after": mean_error("adjusted", bands == b)}
                        for b in BANDS if (bands == b).any()},
            "by_season": {str(s): {"games": len(i), "before": float(before[i].mean()), "after": float(after[i].mean())}
                          for s, i in scored.index[wet].groupby(scored["season"][wet]).items()}}


def adjust(scored: pd.DataFrame, cuts: Mapping[str, float]) -> pd.DataFrame:
    """`placebo` is the wet band's cut on every game, read on dry ones only."""
    return scored.assign(adjusted=apply_cuts(scored["base"], scored["rain_mm"], cuts),
                         placebo=scored["base"] * (1.0 - cuts["wet"]))


def print_result(r: dict) -> None:
    w = r["wet_games"]
    print(show("wet games, no rain -> rain", w))
    print(f"    mean error (actual - predicted) {w['mean_error_before']:+.1f} -> {w['mean_error_after']:+.1f}; "
          f"dry open-air games {r['dry_mean_error']:+.1f}")
    print("    by band:", {b: {k: round(v, 2) for k, v in x.items()} for b, x in r["by_band"].items()})
    print("    by season:", {s: {k: round(v, 2) for k, v in x.items()} for s, x in r["by_season"].items()})
    print(show("all games", r["all_games"]))
    print(show("placebo: dry games given the wet cut (should be worse)", r["placebo_dry"]))


def evaluate(matches: list, rain: pd.Series, totals_report: Mapping, on_cv: Callable[[dict], None]) -> dict:
    """The report. `on_cv` gets it before 2022+ is scored. Raises BaseMismatch before anything is tested or saved."""
    fits = {int(end): stored_fit(row) for end, row in totals_report["fits"].items()}

    def cuts_to(frame: pd.DataFrame, last: int) -> dict[str, float]:
        return fit_cuts(frame[scored_rows(frame, RAIN_FIRST, last)])

    parts, cuts = [], {}
    for s in VALIDATION_SEASONS:
        f = base_frame(fits[s - 1], matches, rain)
        cuts[str(s)] = cuts_to(f, s - 1)
        parts.append(adjust(f[scored_rows(f, s, s)], cuts[str(s)]))
    oof = pd.concat(parts)
    check_base(oof, totals_report["totals_cv"], "Walk-forward")

    cv = compare(oof)
    report: dict = {"run_date": date.today().isoformat(), "cuts": cuts, "cv": cv, "cv_pass": cv["wet_games"]["pass"],
                    "totals_looks": 1, "adopted": False}
    print("Total points, mean absolute error, walk-forward (2014-2019, 2021)")
    print_result(cv)
    print("  share taken off:", {s: {b: round(c, 3) for b, c in x.items()} for s, x in cuts.items()})
    print(f"  -> {'PASS' if report['cv_pass'] else 'FAIL'}")
    on_cv(dict(report))
    if not report["cv_pass"]:
        print(f"\nVerdict: NO. {HOLDOUT_FIRST}+ not scored, no look used.")
        return report

    f = base_frame(fits[DEV_LAST], matches, rain)
    later = f[scored_rows(f, HOLDOUT_FIRST, int(f["season"].max()))]
    check_base(later, totals_report["totals_holdout"], f"{HOLDOUT_FIRST}+")
    report["cuts"]["backtest"] = cuts_to(f, DEV_LAST)
    held = compare(adjust(later, report["cuts"]["backtest"]))
    w = held["wet_games"]
    adopted = bool(w["diff"] < 0 and abs(w["mean_error_after"]) < abs(w["mean_error_before"]))
    report.update(holdout=held, totals_looks=TOTALS_LOOK, adopted=adopted)
    print(f"\n{HOLDOUT_FIRST}+ (totals look {TOTALS_LOOK})")
    print_result(held)
    if adopted:
        live = base_frame(stored_fit(totals_report["live"]["totals"]), matches, rain)
        report["cuts"]["live"] = cuts_to(live, int(live["season"].max()))
        print("  live share taken off:", {b: round(c, 3) for b, c in report["cuts"]["live"].items()})
    print(f"\nVerdict: {'ADOPT' if adopted else 'NO'}")
    return report


def save_model() -> int:
    """The adopted cuts into the saved scores model (nothing is tested again)."""
    report = json.loads(REPORT_PATH.read_text()) if REPORT_PATH.exists() else {}
    if not report.get("adopted"):
        print(f"{REPORT_PATH} holds no adopted result: the model is unchanged.", file=sys.stderr)
        return 1
    model = load(MODEL_PATH)
    model.live.rain, model.backtest.rain = report["cuts"]["live"], report["cuts"]["backtest"]
    save(model, MODEL_PATH)
    print(f"Saved {MODEL_PATH} with the rain cuts: live {model.live.rain}, backtest {model.backtest.rain}")
    return 0


def main(argv: list[str]) -> int:
    if argv == ["--save-model"]:
        return save_model()
    if REPORT_PATH.exists():
        print(f"{REPORT_PATH} exists: this test has already been run, and a second run would be another look.",
              file=sys.stderr)
        return 1
    if not TOTALS_REPORT_PATH.exists():
        print(f"{TOTALS_REPORT_PATH} not found: it holds the base totals' settings (train_scores.py).", file=sys.stderr)
        return 1
    with closing(connect()) as conn:
        matches, weather = read_matches(conn), read_match_weather(conn, RAIN_FIRST)
    if weather["rain_mm"].notna().sum() == 0:
        print("No observed weather: run fetch_weather.R first.", file=sys.stderr)
        return 1
    try:
        report = evaluate(matches, weather.set_index("match_id")["rain_mm"], json.loads(TOTALS_REPORT_PATH.read_text()),
                          lambda cv: REPORT_PATH.write_text(json.dumps(cv, indent=2)))
    except BaseMismatch as error:
        print(f"Stopped: {error}.", file=sys.stderr)
        return 1
    REPORT_PATH.write_text(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
