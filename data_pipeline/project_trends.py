"""Live player trends for the latest fixtured season after its last completed round (pre-season before any game:
how players finished last season). Replaces that season x round's live rows.

Usage (from the repo root, data_pipeline venv active; run by update_round.sh after the lists load):
    python data_pipeline/project_trends.py
"""
import sys
from contextlib import closing

from db.connection import connect
from db.fantasy_lists import latest_fixtured_season, read_club_lists, read_team_ids
from db.fantasy_projections import last_completed_round
from db.player_matches import read_player_matches
from db.trends import replace_trends
from trends.measures import game_values
from trends.model import MODEL_PATH, load_model
from trends.rows import point_rows


def main() -> int:
    try:
        model = load_model(MODEL_PATH)
    except FileNotFoundError as e:
        print(e, file=sys.stderr)
        return 1
    with closing(connect()) as conn:
        season = latest_fixtured_season(conn)
        if season is None:
            print("No fixtured season: load the fixture first", file=sys.stderr)
            return 1
        after_round = last_completed_round(conn, season)
        rows = point_rows(model, game_values(read_player_matches(conn)), read_club_lists(conn), season,
                          after_round)
        version = f"trends:{model.fitted_on}:alpha{model.alpha}" + ("" if model.adopted else ":size")
        written = replace_trends(conn, rows, "live", read_team_ids(conn), version, season=season,
                                 after_round=after_round)
    label = "pre-season" if after_round < 0 else f"after round {after_round}"
    print(f"{season} {label}: {written} trend rows ({version})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
