"""Load an outside AFL Fantasy ranking into fantasy_market_ranks, for the mock draft's market order (blended with our
projected average by the API; a source's own ranks are never shown). By hand, when there is a new copy. Prints every
player not matched to the season's club lists, and stops without writing if too few of the top players match.

Usage (from the repo root, data_pipeline venv active):
    python data_pipeline/load_market_ranks.py --season 2027 --source source1 --as-of 2026-12-29 data_pipeline/data/market/source1.txt
    python data_pipeline/load_market_ranks.py --season 2027 --source source2 --as-of 2026-12-22 data_pipeline/data/market/source2.csv
"""
import argparse
import sys
from contextlib import closing
from datetime import date
from pathlib import Path

from db.connection import connect
from db.injuries import read_named_lists
from db.market_ranks import replace_market_ranks
from market_ranks.match import CHECKED_ROWS, MIN_MATCHED, enough_matched, match_ranks
from market_ranks.parse import READERS


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Load an outside ranking for the mock draft's market order.")
    parser.add_argument("--season", type=int, required=True)
    parser.add_argument("--source", choices=sorted(READERS), required=True)
    parser.add_argument("--as-of", type=date.fromisoformat, required=True, help="the day the copy was taken")
    parser.add_argument("file", type=Path)
    args = parser.parse_args(argv)

    ranks = READERS[args.source](args.file.read_text(encoding="utf-8-sig"))
    if ranks.empty:
        print(f"No ranked players in {args.file}: is it a {args.source} file?", file=sys.stderr)
        return 1
    with closing(connect()) as conn:
        lists = read_named_lists(conn)
        matched, unmatched = match_ranks(ranks, lists[lists["season"] == args.season])
        for line in unmatched:
            print(f"not matched: {line}")
        if not enough_matched(ranks, matched):
            print(f"Under {MIN_MATCHED:.0%} of the first {CHECKED_ROWS} players matched {args.season}'s club lists: "
                  "nothing written.", file=sys.stderr)
            return 1
        written = replace_market_ranks(conn, args.season, args.source, args.as_of, matched)
    print(f"{args.source} {args.as_of}: {written} of {len(ranks)} players loaded for {args.season}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
