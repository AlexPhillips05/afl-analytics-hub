"""Link the market's tips (raw_squiggle_tips, Squiggle's "Punters" consensus of bookmakers' odds) to our fixtures.

Display only: the tips page shows the market's record beside ours and flags games where it tips the other club. The
market is never a model input (model independence). Rebuilds market_tips from the raw rows each run.

Usage (from the repo root, data_pipeline venv active; after fetch_market_tips.R and load_fixture.py):
    python data_pipeline/load_market_tips.py
"""
import sys
from contextlib import closing

from db.connection import connect
from db.market import read_fixture_keys, read_raw_market_tips, replace_market_tips
from market.link import link_market_tips


def main() -> int:
    with closing(connect()) as conn:  # db functions manage their own transactions
        raw = read_raw_market_tips(conn)
        if not raw:
            print("raw_squiggle_tips is empty. Run `Rscript data_pipeline/fetch_market_tips.R --all` first.",
                  file=sys.stderr)
            return 1
        tips, unmatched = link_market_tips(raw, read_fixture_keys(conn, {r.year for r in raw}))
        written = replace_market_tips(conn, tips)
    seasons = sorted({r.year for r in raw})
    print(f"Linked {written} market tips to fixtures ({seasons[0]}-{seasons[-1]})")
    if unmatched:
        print(f"WARNING: {len(unmatched)} market tip(s) matched no fixture:", file=sys.stderr)
        for row in unmatched[:20]:
            print(f"  {row.year} {row.date} {row.hteam} v {row.ateam}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
