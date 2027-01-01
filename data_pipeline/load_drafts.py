"""raw_draft_picks -> player_drafts: every draft entry matched to a player on that club's list. Prints the entries not
matched (most never appeared on a list in our data); stops without writing if too few national picks match.

Usage (from the repo root, data_pipeline venv active; by hand after fetch_drafts.R):
    python data_pipeline/load_drafts.py
"""
import sys
from contextlib import closing

from db.connection import connect
from db.new_players import read_raw_drafts, read_squad_names, replace_player_drafts
from fantasy_projection.drafts import match_entries

MIN_MATCHED = 0.9        # of national draft entries


def main() -> int:
    with closing(connect()) as conn:
        raw = read_raw_drafts(conn)
        if raw.empty:
            print("No draft rows: run fetch_drafts.R first.", file=sys.stderr)
            return 1
        squads = read_squad_names(conn)
        rows, unmatched = match_entries(raw, squads)
        national, missed = match_entries(raw[raw["section"].str.contains("national", case=False)], squads)
        share = len(national) / max(len(national) + len(missed), 1)
        print(f"{len(rows)} entries matched, {len(unmatched)} not; national picks {share:.1%} matched")
        for line in unmatched:
            print(f"  {line}")
        if share < MIN_MATCHED:
            print(f"Fewer than {MIN_MATCHED:.0%} of national picks matched: nothing written.", file=sys.stderr)
            return 1
        print(f"Wrote {replace_player_drafts(conn, rows)} rows to player_drafts")
    return 0


if __name__ == "__main__":
    sys.exit(main())
