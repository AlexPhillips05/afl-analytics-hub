from datetime import date

import pandas as pd

from db.market_ranks import replace_market_ranks
from tests.db.helpers import rows


def ranks(*pairs):
    return pd.DataFrame(pairs, columns=["player_id", "rank"])


def test_a_reload_replaces_only_that_source_and_date(db_conn):
    with db_conn, db_conn.cursor() as cur:
        cur.execute("INSERT INTO players (id, given_name, surname) VALUES ('p1', 'A', 'One'), ('p2', 'B', 'Two')")
    old, new = date(2026, 12, 22), date(2026, 12, 29)
    assert replace_market_ranks(db_conn, 2027, "keeper", old, ranks(("p1", 1), ("p2", 2))) == 2
    assert replace_market_ranks(db_conn, 2027, "keeper", new, ranks(("p1", 1))) == 1
    assert replace_market_ranks(db_conn, 2027, "keeppod", new, ranks(("p2", 1))) == 1
    assert replace_market_ranks(db_conn, 2027, "keeper", new, ranks(("p2", 5))) == 1
    assert rows(db_conn, "SELECT source, as_of, player_id, rank FROM fantasy_market_ranks ORDER BY 1, 2, 4") == [
        ("keeper", old, "p1", 1), ("keeper", old, "p2", 2), ("keeper", new, "p2", 5), ("keeppod", new, "p2", 1)]
