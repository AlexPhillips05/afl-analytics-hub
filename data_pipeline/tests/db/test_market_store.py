from datetime import date, datetime, timezone

import pytest

from db.market import read_fixture_keys, read_raw_market_tips, replace_market_tips
from market.link import FixtureKey, MarketRow, MarketTip
from tests.db.helpers import fixture_game, load_fixtures, rows


def test_raw_rows_fixture_keys_and_replace(db_conn):
    load_fixtures(db_conn, [fixture_game("f1", datetime(2026, 3, 19, 8, 30, tzinfo=timezone.utc)),
                            fixture_game("f2", datetime(2025, 3, 19, 8, 30, tzinfo=timezone.utc), home="Footscray",
                                         away="GWS")])
    with db_conn, db_conn.cursor() as cur:
        cur.execute("""INSERT INTO raw_squiggle_tips (game_id, source_id, source, year, round, date, hteam, ateam,
                           hconfidence, hmargin) VALUES (9, 5, 'Punters', 2026, 1, '2026-03-19 19:30:00', 'Sydney',
                           'Geelong', 61.2, 8.4)""")

    assert read_raw_market_tips(db_conn) == [MarketRow(9, 2026, "2026-03-19 19:30:00", "Sydney", "Geelong", 61.2, 8.4)]
    assert read_fixture_keys(db_conn, [2026]) == [FixtureKey("f1", 2026, date(2026, 3, 19), "Sydney", "Geelong")]

    assert replace_market_tips(db_conn, [MarketTip("f1", 0.6, 8.0, 9), MarketTip("f2", 0.4, None, 10)]) == 2
    assert replace_market_tips(db_conn, [MarketTip("f1", 0.612, 8.4, 9)]) == 1        # replaces, never appends
    (row,) = rows(db_conn, "SELECT fixture_id, source, home_win_prob, pred_home_margin, squiggle_game_id FROM market_tips")
    assert row[:2] == ("f1", "punters")
    assert row[2:4] == (pytest.approx(0.612), pytest.approx(8.4))
    assert row[4] == 9
