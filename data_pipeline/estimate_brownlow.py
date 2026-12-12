"""Estimate the umpires' votes for this season's played home-and-away games (source "live").

A game is estimated once its coaches votes are in; its rows are then locked and never changed. A season whose count
is already done gets no live estimates (the model was trained on it). Prints the games still awaiting coaches votes
and the season's expected-votes leaderboard.

Usage (from the repo root, data_pipeline venv active; after load_player_matches.py and load_fixture.py):
    python data_pipeline/estimate_brownlow.py
"""
import sys
from contextlib import closing

from brownlow.artifact import load
from brownlow.estimates import LIVE, build_estimates, games_to_estimate
from brownlow.evaluate import probability_frame
from brownlow.features import build_features
from db.brownlow import fixture_ids_by_match, insert_live_estimates, live_fixture_ids, read_leaderboard
from db.connection import connect
from db.player_matches import read_player_matches
from train_brownlow import MODEL_PATH


def main() -> int:
    model = load(MODEL_PATH)
    with closing(connect()) as conn:
        features = build_features(read_player_matches(conn))
        if features.empty:
            print("No player_matches: run load_player_matches.py first.", file=sys.stderr)
            return 1
        season = int(features["season"].max())
        if features.loc[features["season"] == season, "brownlow_votes"].notna().any():
            print(f"{season}'s count is done: no live estimates until next season's games.")
            return 0
        fixture_ids = fixture_ids_by_match(conn)
        todo, awaiting = games_to_estimate(features, season, fixture_ids, live_fixture_ids(conn, season))
        inserted = 0
        if todo.any():
            rows = features[todo]
            estimates, _ = build_estimates(probability_frame(rows, model.predict(rows)), fixture_ids, LIVE,
                                           model.version)
            inserted = insert_live_estimates(conn, estimates)
        leaders = read_leaderboard(conn, season)
    new_games = features.loc[todo, "match_id"].nunique()
    print(f"{season}: estimated {new_games} new games ({inserted} rows, {model.version})")
    if awaiting:
        print(f"Awaiting coaches votes: {len(awaiting)} games, e.g. {awaiting[:5]}")
    for rank, (given, surname, games, expected) in enumerate(leaders, start=1):
        print(f"  {rank:>2}. {given} {surname:<20} {expected:5.1f} votes ({games} games)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
