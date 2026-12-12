"""Store honest 2022-2026 Brownlow estimates (source "backtest") from the model fitted on 2012-2021.

Replaces every backtest row; live rows are untouched. Re-run after train_brownlow.py.

Usage (from the repo root, data_pipeline venv active; after train_brownlow.py and load_fixture.py):
    python data_pipeline/seed_brownlow_backtest.py
"""
import sys
from contextlib import closing

from brownlow.artifact import load
from brownlow.estimates import BACKTEST, build_estimates
from brownlow.evaluate import probability_frame
from brownlow.features import build_features, model_rows
from brownlow.training import HOLDOUT_FIRST, HOLDOUT_LAST
from db.brownlow import fixture_ids_by_match, replace_backtest_estimates
from db.connection import connect
from db.player_matches import read_player_matches
from train_brownlow import HOLDOUT_MODEL_PATH


def main() -> int:
    model = load(HOLDOUT_MODEL_PATH)
    with closing(connect()) as conn:
        features = build_features(read_player_matches(conn))
        rows = features[model_rows(features) & features["season"].between(HOLDOUT_FIRST, HOLDOUT_LAST)]
        if rows.empty:
            print("No 2022-2026 games with coaches votes: run load_player_matches.py first.", file=sys.stderr)
            return 1
        estimates, missing = build_estimates(probability_frame(rows, model.predict(rows)),
                                             fixture_ids_by_match(conn), BACKTEST, model.version)
        written = replace_backtest_estimates(conn, estimates)
    if missing:
        print(f"Warning: {len(missing)} games have no linked fixture (run load_fixture.py), e.g. {missing[:3]}")
    print(f"Wrote {written} backtest estimates ({model.version})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
