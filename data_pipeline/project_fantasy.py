"""Project AFL Fantasy scores (source "live") for the next round's fixtures still to start.

Before team sheets: every player from each club's last 3 games ("expected"). After Thursday's extended squads and
Friday's final teams (fetch_lineups.R): the named players with their named positions and statuses. A player no longer
named loses their row. Rows are rewritten on every run until their fixture starts, then never changed.

Usage (from the repo root, data_pipeline venv active; run by update_round.sh and update_lineups.sh):
    python data_pipeline/project_fantasy.py
"""
import sys
from contextlib import closing
from datetime import datetime, timezone

from db.connection import connect
from db.fantasy import (read_fixture_ids, read_next_round_fixtures, read_raw_lineups, read_top_estimates,
                        upsert_players, write_live_estimates)
from db.player_matches import read_player_matches
from fantasy.artifact import load
from fantasy.estimates import LIVE, build_estimates
from fantasy.features import build_features
from fantasy.load import combine, games_frame, upcoming_frame
from fantasy.roster import build_roster, lineup_frame
from train_fantasy import MODEL_PATH


def main() -> int:
    try:
        model = load(MODEL_PATH)
    except FileNotFoundError as e:
        print(e, file=sys.stderr)
        return 1
    now = datetime.now(timezone.utc)
    with closing(connect()) as conn:
        fixtures = read_next_round_fixtures(conn, now)
        if fixtures.empty:
            print("No upcoming fixtures: nothing to project.")
            return 0
        open_ids = set(fixtures["fixture_id"])
        raw = read_raw_lineups(conn)
        lineups = lineup_frame(raw, read_fixture_ids(conn), open_ids)
        upsert_players(conn, raw[raw["provider_id"].isin(open_ids)])
        history = games_frame(read_player_matches(conn), {})
        roster = build_roster(history, fixtures, lineups)
        f = build_features(combine(history, upcoming_frame(roster)), model.settings)
        rows = f[~f["played"].astype(bool)]
        if rows.empty:
            print(f"Warning: no players to project for {len(open_ids)} open fixtures; existing live rows left as "
                  "they are.", file=sys.stderr)
            return 0
        rows = rows.assign(fixture_id=rows["game_key"])
        preds = model.predict(rows)
        written, deleted = write_live_estimates(conn, build_estimates(rows, preds, LIVE, model.version), open_ids,
                                                now)
        top = read_top_estimates(conn, open_ids)
    named = sorted(set(lineups["team"])) if len(lineups) else []
    first = fixtures.iloc[0]
    print(f"{first['season']} round {first['round_number']}: {len(fixtures)} fixtures, {written} rows written, "
          f"{deleted} removed ({model.version}); team sheets for {len(named)} clubs"
          + ("" if named else " (none yet: projecting each club's recent players)"))
    for rank, (given, surname, status, score, p10, p90) in enumerate(top, start=1):
        print(f"  {rank:>2}. {given} {surname:<20} {score:5.1f} ({p10:.0f}-{p90:.0f}) {status}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
