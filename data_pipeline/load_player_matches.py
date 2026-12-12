"""Link the AFL API player stats, the AFL Tables Brownlow votes and the coaches votes into player_matches.

Fails (writing nothing) on any integrity problem: a home-and-away game of a counted season without exactly one 3-, 2-
and 1-vote linked, coaches votes not totalling 30, or a vote-getter that can't be linked (add an alias to
brownlow/names.py). Replacing matches (load_matches.py) clears player_matches (cascade), so run this after it.

Usage (from the repo root, data_pipeline venv active; after fetch_player_stats_afl.R, fetch_coaches_votes.R and
load_matches.py):
    python data_pipeline/load_player_matches.py
"""
import sys
from contextlib import closing

import pandas as pd

from brownlow.load import build_player_matches
from db.connection import connect
from db.matches import read_matches
from db.player_matches import read_afltables_votes, read_raw_api_stats, read_raw_coaches_votes, replace_player_matches
from db.reference import sync_reference_data
from elo.models import MatchResult

FIRST_SEASON = 2012  # the AFL API has player stats from 2012


def coverage(frame: pd.DataFrame, matches: list[MatchResult]) -> pd.DataFrame:
    """Per season: home-and-away games with stats, with coaches votes, and with Brownlow votes."""
    info = {m.match_id: m for m in matches}
    games = frame.groupby("match_id").agg(coaches=("coaches_votes", lambda v: v.notna().any()),
                                          brownlow=("brownlow_votes", lambda v: v.notna().any())).reset_index()
    games["season"] = games["match_id"].map(lambda mid: info[mid].season)
    games = games[[not info[mid].is_final for mid in games["match_id"]]]
    return games.groupby("season").agg(games=("match_id", "count"), with_coaches=("coaches", "sum"),
                                       with_brownlow=("brownlow", "sum"))


def run(conn) -> tuple[pd.DataFrame, list[str], int, list[MatchResult]]:
    """Build and store player_matches. Returns (rows built, warnings, rows written, matches)."""
    matches = read_matches(conn)
    api = read_raw_api_stats(conn)
    if not matches or api.empty:
        raise RuntimeError("Need matches and AFL API player stats: run load_matches.py and fetch_player_stats_afl.R")
    result = build_player_matches(api, read_afltables_votes(conn, FIRST_SEASON), read_raw_coaches_votes(conn),
                                  matches)
    team_ids, _ = sync_reference_data(conn)
    written = replace_player_matches(conn, result.player_matches, team_ids)
    return result.player_matches, result.warnings, written, matches


def main() -> int:
    with closing(connect()) as conn:
        try:
            frame, warnings, written, matches = run(conn)
        except (RuntimeError, ValueError) as e:
            print(e, file=sys.stderr)
            return 1
    for w in warnings:
        print(f"Warning: {w}")
    print(f"Wrote {written} player-match rows ({frame['player_id'].nunique()} players)")
    print(coverage(frame, matches).to_string())
    return 0


if __name__ == "__main__":
    sys.exit(main())
