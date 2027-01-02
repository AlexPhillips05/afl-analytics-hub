"""Load club lists (every fetched season) and AFL Fantasy positions (with history).

Lists -> club_lists and players' date of birth / draft / debut year. Positions: AFL Fantasy's 1-3 positions, else his
line as a fallback. A season with a pre-season positions article (fetch_fantasy_position_lists.R) takes those from
round 0; seasons without one get fallback positions only. Each in-season DPP/TPP update article adds its players' new
positions from the round after the one it followed. The latest fixtured season: before it starts its positions are
rewritten each run; after that a row is added only when a player's positions change.

AFL Fantasy's player file is not used for positions: fetch_fantasy_players.R stores it for Classic prices
(load_classic_prices.py).

Usage (from the repo root, data_pipeline venv active; after fetch_squads.R and fetch_fantasy_position_lists.R):
    python data_pipeline/load_fantasy_lists.py
"""
import sys
from contextlib import closing

import pandas as pd

from db.connection import connect
from db.fantasy_lists import (insert_positions, last_on_field_positions, latest_fixtured_season, latest_positions,
                              next_round, positions_before, read_position_lists, read_raw_squads, read_team_ids,
                              replace_club_lists, replace_season_positions, season_start_date, season_started,
                              seasons_without_positions, upsert_player_details)
from fantasy_projection.lists import club_lists, current_positions, position_changes
from fantasy_projection.position_lists import match_position_list, update_rows


def article_positions(articles: pd.DataFrame, season: int, rows: pd.DataFrame) -> dict[str, list[str]]:
    """The season's article positions matched to its listed players (empty without an article); prints the count."""
    article = articles[(articles["season"] == season) & (articles["after_round"] == -1)]
    if article.empty:
        return {}
    matched, unmatched = match_position_list(article, rows)
    shown = ", ".join(unmatched[:8]) + (", ..." if len(unmatched) > 8 else "")
    print(f"{season} article: {len(matched)} listed players matched; {len(unmatched)} article names not on a "
          f"{season} list{': ' + shown if unmatched else ''}")
    return matched


def load_past_article_positions(conn, lists: pd.DataFrame, articles: pd.DataFrame, latest_season) -> None:
    """Past seasons with an article: its positions from round 0, the rest on the pre-season fallback line."""
    for past in sorted(set(articles["season"]) & set(lists["season"]) - {latest_season}):
        rows = lists[lists["season"] == past]
        start = season_start_date(conn, past)
        before = last_on_field_positions(conn, start) if start is not None else {}
        positions = current_positions(rows, before, article_positions(articles, past, rows))
        replace_season_positions(conn, past, 0, positions)
        print(f"{past} positions (from round 0): {int((~positions['fallback']).sum())} AFL Fantasy, "
              f"{int(positions['fallback'].sum())} on a fallback line")
        load_position_updates(conn, lists, articles, past)


def load_position_updates(conn, lists: pd.DataFrame, articles: pd.DataFrame, season: int) -> None:
    """The season's in-season DPP/TPP updates: each one's players from the round after it (fantasy_positions rows,
    fallback False), checked against the positions held before it. Idempotent (rows are upserted)."""
    rows = lists[lists["season"] == season]
    for after_round, update in articles[(articles["season"] == season) & (articles["after_round"] >= 0)].groupby(
            "after_round"):
        held = {pid: pos for pid, (pos, _) in positions_before(conn, season, int(after_round) + 1).items()}
        changes, unmatched, disagree = update_rows(update, rows, held)
        added = insert_positions(conn, season, int(after_round) + 1, changes)
        print(f"{season} update after round {after_round}: {added} players from round {after_round + 1}"
              + (f"; not matched: {', '.join(unmatched)}" if unmatched else "")
              + (f"; old positions differ: {'; '.join(disagree)}" if disagree else ""))


def backfill_past_positions(conn, lists: pd.DataFrame, latest_season) -> None:
    """Fallback positions (from round 0) for past seasons that have club lists but no positions, so backtest
    projections have a position: the last on-field line before that season started, else the AFL position."""
    for past in seasons_without_positions(conn, latest_season):
        rows = lists[lists["season"] == past]
        start = season_start_date(conn, past)
        before = last_on_field_positions(conn, start) if start is not None else {}
        positions = current_positions(rows, before)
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
        articles = read_position_lists(conn)
        load_past_article_positions(conn, lists, articles, season)
        backfill_past_positions(conn, lists, season)
        current = lists[lists["season"] == season]
        print(f"Lists: {len(lists)} rows, seasons {lists['season'].min()}-{lists['season'].max()}")
        if current.empty:
            print(f"No {season} lists yet: positions not loaded.")
            return 0
        round_ = next_round(conn, season)
        round_ = 0 if round_ is None else round_
        started = season_started(conn, season)
        positions = current_positions(current, last_on_field_positions(conn),
                                      article_positions(articles, season, current))
        if started:
            load_position_updates(conn, lists, articles, season)
            added = insert_positions(conn, season, round_, position_changes(positions, latest_positions(conn, season)))
            what = f"{added} changed"
        else:
            replace_season_positions(conn, season, round_, positions)
            load_position_updates(conn, lists, articles, season)
            what = "pre-season, rewritten"
        print(f"{season} positions (from round {round_}): {what}; "
              f"{int(positions['fallback'].sum())} on a fallback line; "
              f"{int((positions['positions'].map(len) > 1).sum())} with 2+ positions")
    return 0


if __name__ == "__main__":
    sys.exit(main())
