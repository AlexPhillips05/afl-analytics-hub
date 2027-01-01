import pandas as pd

from db.classic import read_prices, replace_projection, store_prices

AT = pd.Timestamp("2027-04-01", tz="UTC")


def rows(*prices):
    return pd.DataFrame([(p, r, price, "playing", 0.1, AT) for p, r, price in prices],
                        columns=["player_id", "round", "price", "status", "owned_by", "fetched_at"])


def test_the_latest_round_is_replaced_and_earlier_ones_are_kept(db_conn):
    with db_conn, db_conn.cursor() as cur:
        cur.execute("INSERT INTO players (id, given_name, surname) VALUES ('a', 'A', 'A'), ('b', 'B', 'B')")
    assert read_prices(db_conn, 2027) == (None, {})
    assert store_prices(db_conn, 2027, rows(("a", 1, 500_000), ("b", 1, 300_000))) == (1, 2)
    store_prices(db_conn, 2027, rows(("a", 1, 510_000)))                       # the same round again: replaced
    assert read_prices(db_conn, 2027) == (1, {"a": 510_000})
    store_prices(db_conn, 2027, rows(("a", 1, 999_000), ("a", 2, 520_000), ("b", 1, 300_000), ("b", 2, 310_000)))
    assert read_prices(db_conn, 2027) == (2, {"a": 520_000, "b": 310_000})
    assert read_prices(db_conn, 2027, 1) == (1, {"a": 510_000, "b": 300_000})      # kept; a gap is filled
    store_prices(db_conn, 2027, rows(("a", 1, 1)))                             # an older file changes nothing
    assert read_prices(db_conn, 2027) == (2, {"a": 520_000, "b": 310_000})


def test_a_projection_replaces_only_its_own_round(db_conn):
    with db_conn, db_conn.cursor() as cur:
        cur.execute("INSERT INTO players (id, given_name, surname) VALUES ('a', 'A', 'A')")
    values = pd.DataFrame([("a", 500_000, 47.1, None)], columns=["player_id", "price", "priced_at", "breakeven"])
    prices = pd.DataFrame([("a", 1, 505_000.5, 490_000.0, 520_000.0)],
                          columns=["player_id", "round", "price", "price_p10", "price_p90"])
    replace_projection(db_conn, 2027, -1, values, prices)
    replace_projection(db_conn, 2027, 1, values, prices)
    assert replace_projection(db_conn, 2027, 1, values, prices.iloc[:0]) == 1
    with db_conn.cursor() as cur:
        cur.execute("SELECT after_round FROM fantasy_classic_price_projections")
        assert cur.fetchall() == [(-1,)]
        cur.execute("SELECT count(*), count(breakeven) FROM fantasy_classic_values")
        assert cur.fetchone() == (2, 0)


def test_magic_numbers_go_with_their_projection(db_conn):
    with db_conn, db_conn.cursor() as cur:
        cur.execute("INSERT INTO players (id, given_name, surname) VALUES ('a', 'A', 'A')")
    values = pd.DataFrame([("a", 500_000, 47.1, None)], columns=["player_id", "price", "priced_at", "breakeven"])
    prices = pd.DataFrame(columns=["player_id", "round", "price", "price_p10", "price_p90"])
    replace_projection(db_conn, 2027, -1, values, prices, {1: 10_600.0})
    replace_projection(db_conn, 2027, 1, values, prices, {2: 10_500.0, 3: 10_400.5})
    replace_projection(db_conn, 2027, 1, values, prices, {2: 10_450.0})
    with db_conn.cursor() as cur:
        cur.execute("SELECT after_round, round, magic FROM fantasy_classic_magic ORDER BY 1, 2")
        assert cur.fetchall() == [(-1, 1, 10_600.0), (1, 2, 10_450.0)]
