"""The between-season correction re-tested one part at a time (spec 2026-12-29-fantasy-between-season-retest): one test,
and the fitted correction if a part is kept.

For each season 2015-2026 a per-game model is trained on earlier seasons only and projects that season from every as-of
point. Each part (fantasy_projection/between.py) is then scored on 2018-2026, every season with an age curve and
coefficients fitted on the seasons before it, against the parts kept so far. Always writes
data/fantasy_between_retest.json. If a part is kept: data/fantasy_between.joblib ("replay" fitted on 2015-2021, "live"
on 2015-2026, both on the current age curve), and both season-projection files use it. Run it once (~8 min).

Usage (from the repo root, data_pipeline venv active):
    python data_pipeline/fit_fantasy_between.py
"""
import json
import sys
from contextlib import closing
from datetime import date

import joblib
import pandas as pd
from joblib import Parallel, delayed

from db.connection import connect
from db.fantasy_lists import read_club_lists, read_dates_of_birth
from db.injuries import read_injury_reports
from db.matches import read_matches
from db.player_matches import read_player_matches
from elo.tuned import STAGE_A_CONFIG
from fantasy.artifact import load as load_model
from fantasy.features import build_features
from fantasy.load import games_frame
from fantasy.ramp import load_ramp
from fantasy.training import fit_before
from fantasy_projection.between import TEST_SEASONS, choose_parts, fit_between
from fantasy_projection.calibration import BETWEEN_PATH, FIT_PATH, LIVE_PATH, load, load_between, save
from fantasy_projection.replay import FrozenElo, rest_frame
from replay_fantasy_season import _records
from train_fantasy import HOLDOUT_MODEL_PATH, win_probabilities

REPORT_PATH = FIT_PATH.parent / "fantasy_between_retest.json"
ROWS_PATH = FIT_PATH.parent / "fantasy_between_rows.pkl"     # if adopt() is interrupted: adopt(kept, load(rows))
SEASONS = tuple(range(2015, 2027))
REPLAY_LAST = 2021        # the stored 2022-2026 replay's correction must not have seen 2022 on
JOBS = 4                  # seasons at once (each holds a copy of the games)


def season_frame(season, model, features, cal, games, lists, dob, elo, reports, ramp) -> pd.DataFrame:
    """rest_frame rows of one season's as-of points, projected by a per-game model trained before it."""
    records = _records(fit_before(model, features, season), cal.availability, games, lists, dob, (season,), elo,
                       reports, cal.injury_table, ramp)
    return rest_frame(records)


def adopt(kept, frame) -> dict:
    """Fits the kept parts for the replay and for live, and switches them on in both season-projection files."""
    cals = {"replay": (FIT_PATH, load(FIT_PATH)), "live": (LIVE_PATH, load(LIVE_PATH))}
    rows = {"replay": frame[frame["season"] <= REPLAY_LAST], "live": frame}
    fitted = {k: fit_between(rows[k], kept, cals[k][1].age_curve) for k in cals}
    joblib.dump({k: m for k, (m, _) in fitted.items()}, BETWEEN_PATH)
    for k, (path, cal) in cals.items():
        cal.between = load_between(k, cal.age_curve)
        save(cal, path)
    return {k: {"const": m.const, "b": list(m.b), "se": se.tolist()} for k, (m, se) in fitted.items()}


def main() -> int:
    if REPORT_PATH.exists():
        print(f"{REPORT_PATH.name} exists: the test has been run. Running it again is a new look at the same seasons.",
              file=sys.stderr)
        return 1
    model, cal, ramp = load_model(HOLDOUT_MODEL_PATH), load(FIT_PATH), load_ramp()
    load(LIVE_PATH)       # adopt() needs it: fail now, not after the test
    if model.mode != "per_stat":
        print("This script needs a per-stat model.", file=sys.stderr)
        return 1
    with closing(connect()) as conn:
        games = games_frame(read_player_matches(conn), win_probabilities(conn))
        elo = FrozenElo(read_matches(conn), STAGE_A_CONFIG)
        lists, dob, reports = read_club_lists(conn), read_dates_of_birth(conn), read_injury_reports(conn)
    features = build_features(games, model.settings)
    frame = pd.concat(Parallel(n_jobs=JOBS)(
        delayed(season_frame)(s, model, features, cal, games, lists, dob, elo, reports, ramp) for s in SEASONS),
        ignore_index=True)
    joblib.dump(frame, ROWS_PATH)
    kept, results = choose_parts(frame, TEST_SEASONS)
    report = {"run": date.today().isoformat(), "seasons": list(TEST_SEASONS), "rows": len(frame), "kept": list(kept),
              "parts": results}
    REPORT_PATH.write_text(json.dumps(report, indent=2))      # the one result is kept whatever happens next
    for r in results:
        m = r["marks"]
        print(f"{r['part']:8} {'KEPT' if r['kept'] else 'dropped'}  " + "  ".join(
            f"{k} {m[k]['diff']:+.3f} (SE {m[k]['se']:.3f})"
            for k in ("early", "late", "early_before", "early_after", "top")) + f"  {m['checks']}")
    if kept:
        report["fitted"] = adopt(kept, frame)
        REPORT_PATH.write_text(json.dumps(report, indent=2))
        print(json.dumps(report["fitted"], indent=2))
    print(f"Between-season parts kept: {', '.join(kept) or 'none (the age curve stays, nothing changed)'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
