"""Fit the per-game 10/50/90% ranges (spec 5 addendum) on spec 1's out-of-fold errors.

Walk-forward CV as train_fantasy.py (validation seasons 2015-2019 and 2021), with the holdout model's feature settings
and model kinds, and the ramp-up applied. The table is fitted on 2015-2018 and checked on 2019 and 2021 (overall
10-90% coverage 78-82%, every band with 1,000+ games 75-85%); if it passes, it is refitted on every validation
season and saved adopted (else saved not adopted: the simulated ranges stay). Saves data/fantasy_ranges.joblib.
About 25 minutes (one out-of-fold pass per stat).

Usage (from the repo root, data_pipeline venv active; after train_fantasy.py and fit_fantasy_ramp.py, before
seed_fantasy_backtest.py):
    python data_pipeline/fit_fantasy_ranges.py
"""
import json
import sys
from contextlib import closing
from dataclasses import replace

from db.connection import connect
from db.player_matches import read_player_matches
from fantasy.artifact import load as load_model
from fantasy.features import build_features
from fantasy.load import games_frame
from fantasy.ramp import load_ramp, ramp_buckets
from fantasy.ranges import RANGES_PATH, check_ranges, fit_ranges, save_ranges
from fantasy.training import oof_expected_scores
from train_fantasy import HOLDOUT_MODEL_PATH, win_probabilities

FIT = (2015, 2016, 2017, 2018)
CHECK = (2019, 2021)


def main() -> int:
    model = load_model(HOLDOUT_MODEL_PATH)
    if model.mode != "per_stat":
        print(f"The holdout model's mode is {model.mode!r}: this script fits on per-stat out-of-fold scores.",
              file=sys.stderr)
        return 1
    with closing(connect()) as conn:
        f = build_features(games_frame(read_player_matches(conn), win_probabilities(conn)), model.settings)
    expected = oof_expected_scores(model, f)
    expected = expected * load_ramp().multipliers(ramp_buckets(f).loc[expected.index])
    rows = f.loc[expected.index]
    e, a = expected.to_numpy(float), rows["fantasy_points"].to_numpy(float)
    fit_m, check_m = rows["season"].isin(FIT).to_numpy(), rows["season"].isin(CHECK).to_numpy()
    passed, check = check_ranges(fit_ranges(e[fit_m], a[fit_m]), e[check_m], a[check_m])
    table = fit_ranges(e, a)
    table = replace(table, adopted=passed, report={**table.report, "check": check, "fit_seasons": list(FIT),
                                                   "check_seasons": list(CHECK)})
    save_ranges(table, RANGES_PATH)
    print(json.dumps(check, indent=2, default=float))
    print(f"Offsets (p10, p50, p90 by band) {table.offsets}: "
          f"{'adopted' if passed else 'NOT adopted (the simulated ranges stay)'}")
    print(f"Saved {RANGES_PATH.name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
