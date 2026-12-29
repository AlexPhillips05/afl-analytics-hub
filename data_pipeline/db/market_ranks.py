"""Outside rankings blended into the mock draft's market order (fantasy_market_ranks)."""
from datetime import date

import pandas as pd
from psycopg2.extras import execute_values


def replace_market_ranks(conn, season: int, source: str, as_of: date, ranks: pd.DataFrame) -> int:
    """Replace one source's list for one date (ranks: player_id, rank) in one transaction; returns the rows written."""
    rows = [(season, source, as_of, r.player_id, int(r.rank)) for r in ranks.itertuples(index=False)]
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM fantasy_market_ranks WHERE season = %s AND source = %s AND as_of = %s",
                    (season, source, as_of))
        execute_values(cur, "INSERT INTO fantasy_market_ranks (season, source, as_of, player_id, rank) VALUES %s", rows)
    return len(rows)
