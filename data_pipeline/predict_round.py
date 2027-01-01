"""Predict every unplayed fixture with the current model, lock tips whose games have started, store Elo ratings.

Also stores the points-per-Elo scale and each club's rating for the latest fixtured season (the Ratings page and the
ladder).

Tip and win probability come from the Elo engine (TUNED_CONFIG); the margin comes from the saved Layer 2 model
(data/layer2_model.joblib, made by train_layer2.py). A live prediction is refreshed on every run until its game
starts (or has a result), then locked for good: season accuracy only counts locked tips. Finally it projects the
season's ladder (ladder/run.py, the same as project_ladder.py).

When data/lineup_model.joblib (train_lineup.py) passed its gates, each game's Elo gap is shifted by the lineup adjustment (team sheets for the next round, expected
lineups from the fantasy round projections for every other game).

The predicted total and the margin range come from data/scores_model.joblib (train_scores.py); without it the tips are
stored with neither. A game with 5mm+ of rain forecast has its total cut (train_scores_rain.py); the tip never changes.

Usage (from the repo root, data_pipeline venv active; after load_matches.py and load_fixture.py):
    python data_pipeline/predict_round.py
"""
import sys
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

from db.connection import connect
from db.matches import read_matches
from db.predictions import lock_started, read_upcoming_fixtures, replace_elo_current, upsert_live
from db.ratings import replace_rating_scale, replace_season_ratings
from db.reference import sync_reference_data
from db.weather import read_fixture_rain
from elo.engine import EloEngine
from elo.tuned import TUNED_CONFIG
from layer2.artifact import load
from ladder.run import describe, project_season
from lineups.run import tip_lineups
from predictions.build import LIVE, MARGIN_INPUTS, apply_lineup, make_prediction, margin_inputs
from predictions.rating_scale import points_per_elo
from scores.live import ScoreFiller, add_scores, rain_or_none

MODEL_PATH = Path(__file__).resolve().parent / "data" / "layer2_model.joblib"
ELO_CONFIG_NAME = "TUNED_CONFIG"


def main() -> int:
    if not MODEL_PATH.exists():
        print(f"{MODEL_PATH} not found: run data_pipeline/train_layer2.py first.", file=sys.stderr)
        return 1
    model = load(MODEL_PATH)
    if not set(model.feature_names) <= set(MARGIN_INPUTS) or model.elo_config_name != ELO_CONFIG_NAME:
        print(f"The saved model needs {model.feature_names} ({model.elo_config_name}); predict_round.py can only "
              f"supply {list(MARGIN_INPUTS)} from {ELO_CONFIG_NAME} for unplayed games.", file=sys.stderr)
        return 1
    model_version = f"elo:{ELO_CONFIG_NAME}+margin:{model.kind}"
    now = datetime.now(timezone.utc)

    with closing(connect()) as conn:  # db functions manage their own transactions
        team_ids, _ = sync_reference_data(conn)
        matches = read_matches(conn)
        engine = EloEngine(TUNED_CONFIG)
        engine.process_matches(matches)
        locked = lock_started(conn, now)
        upcoming = read_upcoming_fixtures(conn, now)
        pres = [engine.predict(home, away, venue, season) for _, season, home, away, venue in upcoming]
        lineups, version_suffix = tip_lineups(conn, upcoming)
        model_version += version_suffix
        pres = [apply_lineup(pre, lineups[fid].home, lineups[fid].away) if fid in lineups else pre
                for (fid, *_), pre in zip(upcoming, pres)]
        margins = model.predict(pd.DataFrame([margin_inputs(p) for p in pres], columns=list(MARGIN_INPUTS))) \
            if pres else pd.DataFrame({"pred_home_margin": []})
        predictions = [
            make_prediction(fid, LIVE, model_version, home, away, pre, margin,
                            lineup_source=lineups[fid].source if fid in lineups else None,
                            lineup_notes=lineups[fid].notes if fid in lineups else None)
            for (fid, _, home, away, _), pre, margin in zip(upcoming, pres, margins["pred_home_margin"])
        ]
        rain = rain_or_none(lambda: read_fixture_rain(conn))
        predictions = add_scores(predictions, lambda m: [
            filler.with_rain(filler.upcoming(home, away, venue, season), rain.get(fid))
            for filler in [ScoreFiller(m.live, matches)] for fid, season, home, away, venue in upcoming])
        written = upsert_live(conn, predictions, team_ids, now)
        rated = replace_elo_current(conn, engine.ratings, team_ids, matches[-1].date, ELO_CONFIG_NAME)
        scale, scale_source = points_per_elo(model, TUNED_CONFIG)
        replace_rating_scale(conn, scale, scale_source, now)
        # The latest season with an unplayed fixture: the ladder shows each club's rating for its next game in it.
        fixtured = max((season for _, season, *_ in upcoming), default=None)
        season_rated = replace_season_ratings(
            conn, fixtured, engine.ratings_for_season(fixtured) if fixtured is not None else {}, team_ids)
        try:
            ladder, ladder_error = project_season(conn, team_ids, now), None
        except ValueError as error:   # the tips are already stored: a ladder problem must not fail the run
            ladder, ladder_error = None, str(error)

    print(f"Elo ({ELO_CONFIG_NAME}) over {len(matches)} matches to {matches[-1].date}; stored {rated} current ratings")
    print(f"Rating scale: {scale:.4f} points per Elo point ({scale_source}); "
          f"stored {season_rated} club ratings for {fixtured if fixtured is not None else 'no fixtured season'}")
    print(f"Locked {locked} live tip(s) whose games have started")
    print(f"Predicted {len(predictions)} upcoming game(s) ({written} stored; locked tips are never changed)")
    if lineups:
        counts = pd.Series([g.source for g in lineups.values()]).value_counts().to_dict()
        print(f"Lineups: {counts}")
    if ladder is not None:
        print(describe(ladder))
    if predictions:
        first = upcoming[0]
        print(f"Next game: {first[2]} v {first[3]} ({first[1]}), tip {predictions[0].tip_team} "
              f"{max(predictions[0].home_win_prob, 1 - predictions[0].home_win_prob):.0%}, "
              f"margin {predictions[0].pred_home_margin:+.1f}")
    if ladder_error is not None:
        print(f"Ladder not projected: {ladder_error}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
