from datetime import datetime, timezone

import pytest

from brownlow.estimates import BACKTEST, LIVE, Estimate
from db.brownlow import (fixture_ids_by_match, insert_live_estimates, live_fixture_ids, read_leaderboard,
                         replace_backtest_estimates)
from tests.db.helpers import fixture_game, load_fixtures, rows

START = datetime(2027, 3, 20, 8, 30, tzinfo=timezone.utc)


def _setup(conn):
    load_fixtures(conn, [fixture_game("f1", START), fixture_game("f2", START.replace(day=27))])
    with conn, conn.cursor() as cur:
        cur.execute("INSERT INTO players (id, given_name, surname) "
                    "VALUES ('a', 'Nick', 'Daicos'), ('b', 'Sam', 'Walsh')")


def _est(fixture, player, expected, source=LIVE, version="v1"):
    return Estimate(fixture, player, source, expected / 3, 0.0, 0.0, expected, version)


def test_live_estimates_are_written_once_and_never_changed(db_conn):
    _setup(db_conn)
    assert insert_live_estimates(db_conn, [_est("f1", "a", 2.4), _est("f1", "b", 0.3)]) == 2
    assert insert_live_estimates(db_conn, [_est("f1", "a", 0.1, version="v2"), _est("f2", "a", 1.5)]) == 1

    assert rows(db_conn, "SELECT fixture_id, player_id, expected_votes, model_version FROM brownlow_estimates "
                         "ORDER BY fixture_id, player_id") == [
        ("f1", "a", 2.4, "v1"), ("f1", "b", 0.3, "v1"), ("f2", "a", 1.5, "v1")]
    assert live_fixture_ids(db_conn, 2027) == {"f1", "f2"}


def test_backtest_replacement_leaves_live_rows(db_conn):
    _setup(db_conn)
    insert_live_estimates(db_conn, [_est("f1", "a", 2.4)])
    replace_backtest_estimates(db_conn, [_est("f1", "a", 1.0, BACKTEST), _est("f1", "b", 1.0, BACKTEST)])
    replace_backtest_estimates(db_conn, [_est("f2", "b", 0.5, BACKTEST)])

    assert rows(db_conn, "SELECT fixture_id, player_id, source FROM brownlow_estimates "
                         "ORDER BY source, fixture_id") == [
        ("f2", "b", BACKTEST), ("f1", "a", LIVE)]


def test_leaderboard_sums_expected_votes(db_conn):
    _setup(db_conn)
    insert_live_estimates(db_conn, [_est("f1", "a", 2.4), _est("f2", "a", 1.5), _est("f1", "b", 0.3)])

    board = read_leaderboard(db_conn, 2027)
    assert [row[:3] for row in board] == [("Nick", "Daicos", 2), ("Sam", "Walsh", 1)]
    assert [row[3] for row in board] == pytest.approx([3.9, 0.3])
    assert fixture_ids_by_match(db_conn) == {}
