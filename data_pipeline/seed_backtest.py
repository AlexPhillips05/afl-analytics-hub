"""Store an honest backtest record for 2022-2026: tips the model would have made, without seeing those seasons.

Elo uses STAGE_A_CONFIG (tuned on 2010-2021 only) and the margin comes from the Elo baseline model trained on scored
2010-2021 games, so every 2022+ tip is out of sample (CLAUDE.md principle 7). Rows have source = 'backtest' and are
locked at each game's start time. Re-running replaces backtest rows only; live predictions are untouched.

Usage (from the repo root, data_pipeline venv active; after load_matches.py and load_fixture.py):
    python data_pipeline/seed_backtest.py
"""
import sys
from contextlib import closing
from datetime import datetime, timezone

from db.connection import connect
from db.matches import read_matches
from db.predictions import read_linked_fixtures, replace_backtest
from db.reference import sync_reference_data
from elo.history import build_history
from elo.tuned import STAGE_A_CONFIG
from layer2.estimators import elo_baseline, model_inputs
from layer2.splits import DEV_FIRST, DEV_LAST, scored_rows
from predictions.build import BACKTEST, make_prediction

FIRST, LAST = DEV_LAST + 1, 2026  # the honest holdout seasons
MODEL_VERSION = f"elo:STAGE_A_CONFIG+margin:baseline({DEV_FIRST}-{DEV_LAST})"


def main() -> int:
    with closing(connect()) as conn:  # db functions manage their own transactions
        team_ids, _ = sync_reference_data(conn)
        history = build_history(read_matches(conn), STAGE_A_CONFIG)
        history["elo_diff"] = history["home_rating_pre"] - history["away_rating_pre"]
        history["vai_diff"] = history["home_vai"] - history["away_vai"]
        train = scored_rows(history, DEV_FIRST, DEV_LAST)
        margin_model = elo_baseline().fit(model_inputs(history[train], "baseline"),
                                          (history["home_score"] - history["away_score"])[train])
        history["pred_home_margin"] = margin_model.predict(model_inputs(history, "baseline"))
        by_match = history.set_index("match_id")

        fixtures = read_linked_fixtures(conn, FIRST, LAST)
        predictions = []
        for fixture_id, match_id, _ in fixtures:
            h = by_match.loc[match_id]
            pre = {"home_rating": h["home_rating_pre"], "away_rating": h["away_rating_pre"], "home_vai": h["home_vai"],
                   "away_vai": h["away_vai"], "expected_home_win_prob": h["expected_home_win_prob"]}
            predictions.append(make_prediction(fixture_id, BACKTEST, MODEL_VERSION, h["home_team"], h["away_team"],
                                               pre, h["pred_home_margin"]))
        written = replace_backtest(conn, predictions, team_ids, {f: start for f, _, start in fixtures},
                                   datetime.now(timezone.utc))
    print(f"Stored {written} backtest predictions for {FIRST}-{LAST} ({MODEL_VERSION})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
