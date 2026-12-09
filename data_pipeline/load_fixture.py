"""Turn raw AFL API fixture rows (raw_afl_fixture) into clean fixtures linked to played matches.

Maps AFL API team/ground names to AFL Tables names (fixture/names.py), upserts fixtures (never deletes:
predictions hang off them) and links each played game to its row in matches.

Usage (from the repo root, data_pipeline venv active; after fetch_fixture.R, and after load_matches.py so
results can be linked):
    python data_pipeline/load_fixture.py
"""
import sys
from contextlib import closing

from db.connection import connect
from db.fixtures import link_matches, read_raw_fixture, unlinked_played, upsert_fixtures
from db.reference import sync_reference_data
from fixture.clean import clean_fixture


def main() -> int:
    with closing(connect()) as conn:  # db functions manage their own transactions
        team_ids, venue_ids = sync_reference_data(conn)
        raw = read_raw_fixture(conn)
        if raw.empty:
            print("raw_afl_fixture is empty. Run `Rscript data_pipeline/fetch_fixture.R` first.", file=sys.stderr)
            return 1
        games = clean_fixture(raw)
        written = upsert_fixtures(conn, games, team_ids, venue_ids)
        linked = link_matches(conn)
        missing = unlinked_played(conn)
    skipped = len(raw) - len(games)
    print(f"Loaded {written} fixture games ({min(g.season for g in games)}-{max(g.season for g in games)}); "
          f"skipped {skipped} finals with teams not yet known")
    print(f"Linked {linked} fixtures to played matches")
    if missing:
        print(f"WARNING: {len(missing)} fixture(s) dated on or before the latest result have no match:", file=sys.stderr)
        for row in missing[:20]:
            print(f"  {row}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
