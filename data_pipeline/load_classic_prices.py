"""AFL Fantasy Classic's prices: raw_fantasy_classic_players -> fantasy_classic_prices. The latest round is replaced,
earlier rounds are kept. Also prints where the file's positions differ from ours (ours come from the yearly articles).

Usage (from the repo root, data_pipeline venv active; after fetch_fantasy_players.R and load_fantasy_lists.py):
    python data_pipeline/load_classic_prices.py
    python data_pipeline/load_classic_prices.py --history 2025 data_pipeline/data/afl_fantasy_2025_players.json   # once
"""
import json
import sys
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

from db.classic import read_raw_classic, store_prices
from db.connection import connect
from db.fantasy_lists import latest_fixtured_season, read_latest_position_map, read_player_names, season_started
from fantasy_classic.file import last_seasons, position_differences, price_rows

SHOWN = 10


def history(path: Path, season: int) -> pd.DataFrame:
    """The 2025 file's own layout (first_name, stats.prices by round) as raw rows."""
    now = datetime.now(timezone.utc)
    return pd.DataFrame([
        {"season": season, "fantasy_id": p["id"], "given_name": p["first_name"], "surname": p["last_name"],
         "positions": "", "status": None, "round": int(r), "price": price, "owned_by": None, "fetched_at": now}
        for p in json.loads(path.read_text()) for r, price in (p["stats"]["prices"] or {}).items()])


def _names(names: list[str]) -> str:
    return ", ".join(names[:SHOWN]) + (", ..." if len(names) > SHOWN else "")


def main() -> int:
    with closing(connect()) as conn:
        past = "--history" in sys.argv
        if past:
            season, path = sys.argv[sys.argv.index("--history") + 1:][:2]
            season, raw = int(season), history(Path(path), int(season))
        else:
            season, raw = latest_fixtured_season(conn), read_raw_classic(conn)
            if raw.empty:
                print("No AFL Fantasy file stored: run fetch_fantasy_players.R. Prices left as they are.")
                return 0
            if int(raw["season"].iloc[0]) != season:
                print(f"The AFL Fantasy file is for {int(raw['season'].iloc[0])}, not {season}: "
                      "prices left as they are.")
                return 0
            if last_seasons(raw, season_started(conn, season)):
                print(f"The AFL Fantasy file has prices up to round {int(raw['round'].max())} before {season} has "
                      "started, so they are last season's: prices left as they are.", file=sys.stderr)
                return 0
        rows, unmatched = price_rows(raw, set(read_player_names(conn)))
        if rows.empty:
            print("None of the file's players match ours: prices left as they are.", file=sys.stderr)
            return 0
        latest, written = store_prices(conn, season, rows)
        if not written:
            print(f"Warning: prices for a later round than {latest} are already stored, so none were written.",
                  file=sys.stderr)
        print(f"{season} Classic prices: {rows['player_id'].nunique()} players, up to round {latest}; "
              f"{written} rows written"
              + (f"; not matched: {_names(unmatched)}" if unmatched else ""))
        if not past:
            differ = position_differences(raw, read_latest_position_map(conn, season))
            print(f"Positions: {len(differ)} differ from ours" + (f" ({_names(differ)})" if differ else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
