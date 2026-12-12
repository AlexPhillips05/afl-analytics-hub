"""Project this season's Brownlow count (source "live") after the latest round with vote estimates.

Re-running replaces that round's rows; earlier rounds stay as a record. Off-season (no live estimates, or the count
is done) it writes nothing.

Usage (from the repo root, data_pipeline venv active; after estimate_brownlow.py):
    python data_pipeline/project_brownlow.py
"""
import sys
from contextlib import closing
from datetime import datetime, timezone

from brownlow_projection.run import SIMULATIONS, project_live
from db.brownlow_projections import read_player_names
from db.connection import connect
from db.reference import sync_reference_data


def main() -> int:
    with closing(connect()) as conn:
        team_ids, _ = sync_reference_data(conn)
        run = project_live(conn, team_ids, datetime.now(timezone.utc))
        if run is None:
            print("No live Brownlow projection until next season's games are estimated.")
            return 0
        names = read_player_names(conn)
    print(f"Brownlow {run.season} after round {run.round}: {SIMULATIONS:,} simulated counts, {len(run.table)} rows")
    for rank, r in enumerate(run.table.head(10).itertuples(index=False), start=1):
        chance = "ineligible" if r.ineligible else f"{r.p_win:6.1%} win"
        print(f"  {rank:>2}. {names.get(r.player_id, r.player_id):<24} {r.team:<16} {r.expected_total:5.1f} "
              f"({r.low:.0f}-{r.high:.0f})  {chance}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
