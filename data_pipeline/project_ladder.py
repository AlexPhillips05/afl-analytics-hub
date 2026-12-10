"""Project the ladder for the latest fixtured season and store it in ladder_projections.

Simulates every unplayed home-and-away fixture 10,000 times from its stored live prediction (predict_round.py runs
this automatically after predicting; run it on its own after predict_round.py has stored live predictions if you
only want the ladder refreshed).

Usage (from the repo root, data_pipeline venv active):
    python data_pipeline/project_ladder.py
"""
import sys
from contextlib import closing
from datetime import datetime, timezone

from db.connection import connect
from db.reference import sync_reference_data
from ladder.run import describe, project_season


def main() -> int:
    with closing(connect()) as conn:
        team_ids, _ = sync_reference_data(conn)
        try:
            run = project_season(conn, team_ids, datetime.now(timezone.utc))
        except ValueError as error:
            print(f"Ladder not projected: {error}", file=sys.stderr)
            return 1
    print(describe(run))
    return 0


if __name__ == "__main__":
    sys.exit(main())
