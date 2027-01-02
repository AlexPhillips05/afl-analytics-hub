from datetime import date, datetime, timedelta, timezone

import pandas as pd

from db.fantasy import (read_fixture_ids, read_next_round_fixtures, read_raw_lineups, read_top_estimates,
                        replace_backtest_estimates, upsert_players, write_live_estimates,
                        write_named_chances)
from db.matches import replace_matches
from fantasy.estimates import BACKTEST, LIVE, FantasyEstimate
from tests.db.helpers import fixture_game, load_fixtures, played_match, rows

NOW = datetime(2027, 3, 18, tzinfo=timezone.utc)


def _setup(conn):
    ids = load_fixtures(conn, [
        fixture_game("f1", NOW + timedelta(days=2)),                 # round 1, still to start
        fixture_game("f0", NOW - timedelta(hours=1)),                # round 1, started
        fixture_game("f2", NOW + timedelta(days=9), round_number=2, round_name="Round 2"),
    ])
    upsert_players(conn, pd.DataFrame({"player_id": ["a", "b"], "given_name": ["Nick", "Sam"],
                                       "surname": ["Daicos", "Walsh"]}))
    return ids


def _est(fixture, player, score, source=LIVE, status="expected"):
    return FantasyEstimate(fixture, player, source, status, "C", 80.0, *[1.0] * 9, score, score - 20, score,
                           score + 20, "v1")


def _scores(conn):
    return rows(conn, "SELECT fixture_id, player_id, source, status, expected_score FROM fantasy_estimates "
                      "ORDER BY source, fixture_id, player_id")


def test_live_rows_only_for_fixtures_still_to_start(db_conn):
    _setup(db_conn)
    assert write_live_estimates(db_conn, [_est("f1", "a", 90), _est("f0", "a", 80)], {"f1", "f0"}, NOW) == (1, 0)
    assert _scores(db_conn) == [("f1", "a", LIVE, "expected", 90.0)]


def test_rewrite_updates_and_removes_players_no_longer_named(db_conn):
    _setup(db_conn)
    write_live_estimates(db_conn, [_est("f1", "a", 90), _est("f1", "b", 70)], {"f1"}, NOW)
    assert write_live_estimates(db_conn, [_est("f1", "a", 95, status="selected")], {"f1"}, NOW) == (1, 1)
    assert _scores(db_conn) == [("f1", "a", LIVE, "selected", 95.0)]


def test_rows_never_change_once_the_fixture_starts(db_conn):
    _setup(db_conn)
    write_live_estimates(db_conn, [_est("f1", "a", 90), _est("f1", "b", 70)], {"f1"}, NOW)
    later = NOW + timedelta(days=3)
    assert write_live_estimates(db_conn, [_est("f1", "a", 10)], {"f1"}, later) == (0, 0)
    assert [r[4] for r in _scores(db_conn)] == [90.0, 70.0]


def test_future_fixture_with_a_result_is_never_written_or_deleted(db_conn):
    team_ids, venue_ids = _setup(db_conn)
    write_live_estimates(db_conn, [_est("f1", "a", 90), _est("f2", "a", 50)], {"f1", "f2"}, NOW)
    replace_matches(db_conn, [played_match(1, date(2027, 3, 17))], team_ids, venue_ids)
    with db_conn, db_conn.cursor() as cur:
        cur.execute("UPDATE fixtures SET match_id = (SELECT id FROM matches LIMIT 1) WHERE id = 'f2'")
    assert write_live_estimates(db_conn, [_est("f1", "a", 91), _est("f2", "b", 10)], {"f1", "f2"}, NOW) == (1, 0)
    assert [(r[0], r[1], r[4]) for r in _scores(db_conn)] == [("f1", "a", 91.0), ("f2", "a", 50.0)]


def test_empty_estimates_clear_only_open_fixtures_in_the_given_set(db_conn):
    _setup(db_conn)
    write_live_estimates(db_conn, [_est("f1", "a", 90), _est("f2", "a", 80)], {"f1", "f2"}, NOW)
    write_live_estimates(db_conn, [_est("f0", "a", 50)], {"f0"}, NOW - timedelta(hours=2))  # f0 was open then
    assert write_live_estimates(db_conn, [], {"f1", "f0"}, NOW) == (0, 1)
    assert [(r[0], r[1]) for r in _scores(db_conn)] == [("f0", "a"), ("f2", "a")]


def test_backtest_replacement_leaves_live_rows(db_conn):
    _setup(db_conn)
    write_live_estimates(db_conn, [_est("f1", "a", 90)], {"f1"}, NOW)
    replace_backtest_estimates(db_conn, [_est("f0", "a", 50, BACKTEST), _est("f0", "b", 60, BACKTEST)])
    replace_backtest_estimates(db_conn, [_est("f0", "b", 61, BACKTEST)])
    assert _scores(db_conn) == [("f0", "b", BACKTEST, "expected", 61.0), ("f1", "a", LIVE, "expected", 90.0)]
    assert read_top_estimates(db_conn, {"f1"})[0][:2] == ("Nick", "Daicos")


def test_next_round_fixtures_and_players(db_conn):
    _setup(db_conn)
    fx = read_next_round_fixtures(db_conn, NOW)
    assert fx["fixture_id"].tolist() == ["f1"] and fx["home_win_prob"].isna().all()
    assert fx[["home_team", "away_team"]].iloc[0].tolist() == ["Sydney", "Geelong"]
    upsert_players(db_conn, pd.DataFrame({"player_id": ["a", "c"], "given_name": ["X", "New"],
                                          "surname": ["Y", "Debut"]}))
    assert rows(db_conn, "SELECT id, given_name FROM players ORDER BY id") == [("a", "Nick"), ("b", "Sam"),
                                                                                ("c", "New")]
    assert read_fixture_ids(db_conn) == {"f0", "f1", "f2"}


def test_raw_lineups_are_read_back(db_conn):
    with db_conn, db_conn.cursor() as cur:
        cur.execute("INSERT INTO raw_afl_lineups (provider_id, season, round_number, team, player_id, given_name, "
                    "surname, position, team_status) VALUES ('f1', 2027, 1, 'Sydney Swans', 'a', 'Nick', 'Daicos', "
                    "'C', 'FINAL_TEAM')")
    raw = read_raw_lineups(db_conn)
    assert raw[["provider_id", "team", "position", "team_status"]].values.tolist() == [
        ["f1", "Sydney Swans", "C", "FINAL_TEAM"]]


def test_a_clubs_named_chances_are_replaced_and_other_clubs_kept(db_conn):
    _setup(db_conn)
    upsert_players(db_conn, pd.DataFrame({"player_id": ["c"], "given_name": ["Max"], "surname": ["Holmes"]}))
    def named(*items):
        return pd.DataFrame([(2027, 1, team, player, chance, 1) for team, player, chance in items],
                            columns=["season", "round_number", "team", "player_id", "chance", "sheet_round"])
    first = named(("Sydney", "a", 1.0), ("Geelong", "b", 0.6), ("Geelong", "c", 1.0))
    assert write_named_chances(db_conn, first) == 3
    write_named_chances(db_conn, named(("Geelong", "b", 1.0)))
    assert write_named_chances(db_conn, named()) == 0
    assert rows(db_conn, "SELECT player_id, chance FROM fantasy_named_chances ORDER BY 1") == [("a", 1.0), ("b", 1.0)]


def test_a_second_sheet_replaces_the_later_rounds_of_the_first_too(db_conn):
    _setup(db_conn)
    upsert_players(db_conn, pd.DataFrame({"player_id": ["c"], "given_name": ["Max"], "surname": ["Holmes"]}))
    def named(*items):
        return pd.DataFrame([(2027, *item) for item in items],
                            columns=["season", "round_number", "team", "player_id", "chance", "sheet_round"])
    write_named_chances(db_conn, named(
        (1, "Sydney", "a", 1.0, 1), (2, "Sydney", "a", 0.9, 1),
        (1, "Geelong", "b", 0.6, 1), (2, "Geelong", "b", 0.7, 1), (3, "Geelong", "b", 0.7, 1),
        (1, "Geelong", "c", 1.0, 1), (2, "Geelong", "c", 0.9, 1)))
    assert write_named_chances(db_conn, named((1, "Geelong", "b", 1.0, 1), (2, "Geelong", "b", 0.8, 1))) == 2
    stored = "SELECT round, player_id, chance, sheet_round FROM fantasy_named_chances ORDER BY 2, 1"
    assert rows(db_conn, stored) == [(1, "a", 1.0, 1), (2, "a", 0.9, 1), (1, "b", 1.0, 1), (2, "b", 0.8, 1)]
    # The next round's sheet leaves the last one's own rows: that round may still be under way elsewhere.
    write_named_chances(db_conn, named((2, "Geelong", "b", 0.0, 2)))
    assert rows(db_conn, stored)[2:] == [(1, "b", 1.0, 1), (2, "b", 0.0, 2)]
