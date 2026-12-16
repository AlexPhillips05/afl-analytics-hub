"""Load the AFL.com.au injury list snapshots (raw_afl_injury_list, from fetch_injury_list.R) into injury_reports:
each row matched to a listed player of the snapshot's season (by the table's club, else name by name) with its
estimated return parsed (fantasy_projection/injuries.py). Every snapshot is reloaded (seconds).

Usage (from the repo root, data_pipeline venv active; after fetch_injury_list.R):
    python data_pipeline/load_injury_list.py
"""
import sys
from contextlib import closing

import pandas as pd

from db.connection import connect
from db.fantasy_lists import read_team_ids
from db.injuries import read_club_rounds, read_named_lists, read_raw_injury_list, replace_injury_reports
from fantasy_projection.injuries import match_reports


def next_rounds(rounds: pd.DataFrame, season: int, day: pd.Timestamp) -> dict[str, int]:
    """Each club's next home-and-away round after `day` in `season`."""
    ahead = rounds[(rounds["season"] == season) & (rounds["date"] > day)]
    return ahead.groupby("team")["round_number"].first().astype(int).to_dict()


def main() -> int:
    with closing(connect()) as conn:
        raw = read_raw_injury_list(conn)
        if raw.empty:
            print("No injury list rows: run Rscript data_pipeline/fetch_injury_list.R first.", file=sys.stderr)
            return 1
        lists, rounds, team_ids = read_named_lists(conn), read_club_rounds(conn), read_team_ids(conn)
        total, missing = 0, 0
        for updated, snap in raw.groupby("updated_date", sort=True):
            day = pd.Timestamp(updated)
            season = day.year
            season_list = lists[lists["season"] == season]
            if season_list.empty:
                print(f"{updated}: no {season} club lists: skipped")
                continue
            reports, unmatched = match_reports(snap, season_list, next_rounds(rounds, season, day))
            total += replace_injury_reports(conn, season, updated, snap["source"].iloc[0], reports, team_ids)
            missing += len(unmatched)
            if len(unmatched) > max(3, 0.1 * len(snap)):
                print(f"{updated}: {len(reports)} matched; not matched: {', '.join(unmatched[:8])}"
                      + (" ..." if len(unmatched) > 8 else ""))
        print(f"{raw['updated_date'].nunique()} snapshots, {total} reports; {missing} rows not matched")
    return 0


if __name__ == "__main__":
    sys.exit(main())
