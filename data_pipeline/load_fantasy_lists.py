"""Load club lists (every fetched season), AFL Fantasy positions (with history) and benchmarks.

Lists -> club_lists and players' date of birth / draft / debut year. For the latest fixtured season: positions (a row
only when a player's positions change; AFL Fantasy's 1-3 positions, else his line as a fallback) and AFL Fantasy's
projection and status (skipped while the file is still last season's game).

Usage (from the repo root, data_pipeline venv active; after fetch_squads.R and fetch_fantasy_players.R):
    python data_pipeline/load_fantasy_lists.py
"""
import sys
from contextlib import closing
from datetime import datetime, timezone

import pandas as pd

from db.connection import connect
from db.fantasy_lists import (fetch_times, insert_positions, last_on_field_positions, latest_fixtured_season,
                              latest_positions, next_round, read_raw_fantasy_players, read_raw_squads, read_team_ids,
                              replace_benchmarks, replace_club_lists, season_start_date, season_started,
                              seasons_without_positions, upsert_player_details)
from fantasy_projection.lists import (benchmarks, club_lists, current_positions, position_changes,
                                      stale_benchmark_reason, stale_fantasy_file)


def backfill_past_positions(conn, lists: pd.DataFrame, latest_season) -> None:
    """Fallback positions (from round 0) for past seasons that have club lists but no positions, so backtest
    projections have a position: the last on-field line before that season started, else the AFL position."""
    for past in seasons_without_positions(conn, latest_season):
        rows = lists[lists["season"] == past]
        start = season_start_date(conn, past)
        before = last_on_field_positions(conn, start) if start is not None else {}
        positions = current_positions(rows, pd.DataFrame(), before)
        added = insert_positions(conn, past, 0, positions)
        print(f"{past} positions (backtest, fallback): {added} players")


def main() -> int:
    with closing(connect()) as conn:
        raw = read_raw_squads(conn)
        if raw.empty:
            print("No raw lists: run Rscript data_pipeline/fetch_squads.R --all first.", file=sys.stderr)
            return 1
        lists = club_lists(raw)
        team_ids = read_team_ids(conn)
        upsert_player_details(conn, lists)
        for season, rows in lists.groupby("season"):
            replace_club_lists(conn, int(season), rows, team_ids)
        season = latest_fixtured_season(conn)
        backfill_past_positions(conn, lists, season)
        current = lists[lists["season"] == season]
        print(f"Lists: {len(lists)} rows, seasons {lists['season'].min()}-{lists['season'].max()}")
        if current.empty:
            print(f"No {season} lists yet: positions and benchmarks not loaded.")
            return 0
        round_ = next_round(conn, season)
        round_ = 0 if round_ is None else round_
        fantasy = read_raw_fantasy_players(conn)
        positions = current_positions(current, fantasy, last_on_field_positions(conn))
        added = insert_positions(conn, season, round_, position_changes(positions, latest_positions(conn, season)))
        print(f"{season} positions (from round {round_}): {added} changed; "
              f"{int(positions['fallback'].sum())} on a fallback line; "
              f"{int((positions['positions'].map(len) > 1).sum())} with 2+ positions")
        if fantasy.empty:
            print("No AFL Fantasy rows: positions fall back to lines; no benchmark.")
        elif stale_fantasy_file(fantasy, season_started(conn, season)):
            print("The AFL Fantasy file is still last season's game: benchmark skipped.")
        elif reason := stale_benchmark_reason(*fetch_times(conn, season), pd.Timestamp(datetime.now(timezone.utc))):
            print(f"Benchmark skipped: {reason}.")
        else:
            rows, unmatched = benchmarks(fantasy, set(current["player_id"]))
            replace_benchmarks(conn, season, round_, rows)
            print(f"Benchmark: {len(rows)} players ({unmatched} AFL Fantasy players not on a {season} list)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
