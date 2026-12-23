"""Honest 2022-2026 fantasy backtest: the 2012-2021 model (fantasy_holdout_model.joblib) projects every played game,
each player at the named position and status the final team showed. Replaces every backtest row.

Usage (from the repo root, data_pipeline venv active; after train_fantasy.py):
    python data_pipeline/seed_fantasy_backtest.py
"""
import sys
from contextlib import closing

import numpy as np

from db.brownlow import fixture_ids_by_match
from db.connection import connect
from db.fantasy import replace_backtest_estimates
from db.player_matches import read_player_matches
from fantasy.artifact import load
from fantasy.estimates import BACKTEST, backtest_status, build_estimates
from fantasy.features import build_features
from fantasy.load import games_frame
from fantasy.ramp import apply_ramp, load_ramp, ramp_buckets
from fantasy.ranges import apply_ranges, load_ranges
from fantasy.training import HOLDOUT_FIRST, HOLDOUT_LAST, trainable
from train_fantasy import HOLDOUT_MODEL_PATH, win_probabilities

DRAWS = 2000


def main() -> int:
    model = load(HOLDOUT_MODEL_PATH)
    with closing(connect()) as conn:
        f = build_features(games_frame(read_player_matches(conn), win_probabilities(conn)), model.settings)
        fixture_ids = fixture_ids_by_match(conn)
        rows = f[trainable(f) & f["season"].between(HOLDOUT_FIRST, HOLDOUT_LAST)
                 & f["game_key"].isin(set(fixture_ids))]
        rows = rows.assign(fixture_id=rows["game_key"].map(fixture_ids),
                           status=rows["position"].map(backtest_status))
        preds = model.predict(rows, n_draws=DRAWS)
        ramp = load_ramp()
        preds = apply_ramp(preds, ramp.multipliers(ramp_buckets(f).loc[rows.index]))
        ranges = load_ranges()
        if ranges is None:
            print("No range fit (data/fantasy_ranges.joblib): run fit_fantasy_ranges.py; using the simulated ranges.",
                  file=sys.stderr)
        else:
            preds = apply_ranges(preds, ranges)
        version = (model.version + ("+ramp" if ramp.adopted else "")
                   + ("+ranges" if ranges is not None and ranges.adopted else ""))
        written = replace_backtest_estimates(conn, build_estimates(rows, preds, BACKTEST, version))
    err = np.abs(preds["expected_score"] - rows["fantasy_points"])
    print(f"Wrote {written} backtest rows ({version})")
    actual = rows["fantasy_points"]
    inside = (actual >= preds["p10"]) & (actual <= preds["p90"])
    for season, e in err.groupby(rows["season"]):
        print(f"  {season}: MAE {e.mean():.2f}, 10-90% coverage {inside[e.index].mean():.1%} "
              f"over {len(e)} player games")
    return 0


if __name__ == "__main__":
    sys.exit(main())
