"""Store an honest backtest record for 2022-2026: tips the model would have made, without seeing those seasons.

Elo uses STAGE_A_CONFIG (tuned on 2010-2021 only) and the margin comes from the Elo baseline model trained on scored
2010-2021 games, so every 2022+ tip is out of sample (CLAUDE.md principle 7). Rows have source = 'backtest' and are
locked at each game's start time. Predicted totals allow for the rain that fell (past forecasts aren't stored). Re-running replaces backtest rows only; live predictions are untouched.

Usage (from the repo root, data_pipeline venv active; after load_matches.py and load_fixture.py):
    python data_pipeline/seed_backtest.py
"""
import sys
from contextlib import closing
from datetime import datetime, timezone

import pandas as pd

from db.connection import connect
from db.matches import read_matches
from db.predictions import read_linked_fixtures, replace_backtest
from db.reference import sync_reference_data
from db.weather import read_fixture_rain
from elo.history import build_history
from elo.tuned import STAGE_A_CONFIG
from layer2.estimators import elo_baseline, model_inputs
from layer2.splits import DEV_FIRST, DEV_LAST, scored_rows
from db.lineups import read_club_lists, read_player_names, read_round_labels
from lineups.run import backtest_games, backtest_notes, backtest_sides, load_adopted
from predictions.build import BACKTEST, apply_lineup, make_prediction
from scores.live import ScoreFiller, add_scores, rain_or_none

FIRST, LAST = DEV_LAST + 1, 2026  # the honest holdout seasons
MODEL_VERSION = f"elo:STAGE_A_CONFIG+margin:baseline({DEV_FIRST}-{DEV_LAST})"


def main() -> int:
    with closing(connect()) as conn:  # db functions manage their own transactions
        team_ids, _ = sync_reference_data(conn)
        matches = read_matches(conn)
        history = build_history(matches, STAGE_A_CONFIG)
        history["elo_diff"] = history["home_rating_pre"] - history["away_rating_pre"]
        history["vai_diff"] = history["home_vai"] - history["away_vai"]
        train = scored_rows(history, DEV_FIRST, DEV_LAST)
        margin_model = elo_baseline().fit(model_inputs(history[train], "baseline"),
                                          (history["home_score"] - history["away_score"])[train])
        lineup_model = load_adopted()
        sides, notes = {}, {}
        if lineup_model is not None:
            games = backtest_games(conn)
            sides = backtest_sides(games, history, lineup_model)
            notes = backtest_notes(games, history, lineup_model, read_player_names(conn), read_club_lists(conn),
                                   read_round_labels(conn))
        version = MODEL_VERSION + (f"+lineup:{lineup_model.settings.value.metric}" if lineup_model else "")
        shift = pd.Series({m: h - a for m, (h, a) in sides.items()}, dtype=float)
        shifted = model_inputs(history, "baseline").assign(
            elo_diff=history["elo_diff"] + history["match_id"].map(shift).fillna(0.0).to_numpy())
        history["pred_home_margin"] = margin_model.predict(shifted)
        by_match = history.set_index("match_id")

        fixtures = read_linked_fixtures(conn, FIRST, LAST)
        predictions = []
        for fixture_id, match_id, _ in fixtures:
            h = by_match.loc[match_id]
            pre = {"home_rating": h["home_rating_pre"], "away_rating": h["away_rating_pre"], "home_vai": h["home_vai"],
                   "away_vai": h["away_vai"], "expected_home_win_prob": h["expected_home_win_prob"]}
            source = None
            if match_id in sides:
                pre, source = apply_lineup(pre, *sides[match_id]), "sheet"
            predictions.append(make_prediction(fixture_id, BACKTEST, version, h["home_team"], h["away_team"],
                                               pre, h["pred_home_margin"], lineup_source=source,
                                               lineup_notes=notes.get(match_id) if source else None))
        rain = rain_or_none(lambda: read_fixture_rain(conn, observed_only=True))

        def fill(model):
            filler = ScoreFiller(model.backtest, matches)
            played = filler.played()
            return [filler.with_rain(played.get(m, (None, model.backtest.half_width)), rain.get(f)) for f, m, _ in fixtures]

        predictions = add_scores(predictions, fill)
        written = replace_backtest(conn, predictions, team_ids, {f: start for f, _, start in fixtures},
                                   datetime.now(timezone.utc))
    print(f"Stored {written} backtest predictions for {FIRST}-{LAST} ({version})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
