from dataclasses import replace
from datetime import date, datetime, timezone

import numpy as np
import pandas as pd
import pytest

from brownlow.estimates import BACKTEST as ESTIMATE_BACKTEST, LIVE as ESTIMATE_LIVE, Estimate
from brownlow_projection.run import project_live
from db.brownlow import insert_live_estimates, replace_backtest_estimates
from db.brownlow_projections import (latest_live_season, read_actual_votes, read_appearances, read_backtest_win_probs,
                                     read_estimates, read_model_version, read_unplayed, replace_backtest,
                                     replace_round, season_counted)
from db.matches import replace_matches
from db.reference import sync_reference_data
from tests.db.helpers import fixture_game, load_fixtures, played_match, rows

NOW = datetime(2027, 4, 1, tzinfo=timezone.utc)


def _setup(conn) -> dict[str, int]:
    team_ids, _ = sync_reference_data(conn)
    with conn, conn.cursor() as cur:
        cur.execute("INSERT INTO players (id, given_name, surname) "
                    "VALUES ('a', 'Nick', 'Daicos'), ('b', 'Sam', 'Walsh')")
    return team_ids


def _table(expected_a: float, p_win_b=0.2) -> pd.DataFrame:
    return pd.DataFrame({
        "player_id": ["a", "b"], "team": ["Collingwood", "Carlton"], "votes_so_far": [3.0, 1.0],
        "expected_total": [expected_a, 10.0], "low": [5.0, 6.0], "high": [15.0, 14.0],
        "p_win": [0.8, p_win_b], "p_top3": [0.9, 0.5], "ineligible": [False, p_win_b is np.nan],
    })


def test_replacing_a_live_round_keeps_other_rounds(db_conn):
    team_ids = _setup(db_conn)
    replace_round(db_conn, 2027, 1, "live", _table(12.0), team_ids, 10000, NOW, "v1")
    replace_round(db_conn, 2027, 2, "live", _table(13.0), team_ids, 10000, NOW, "v1")
    replace_round(db_conn, 2027, 2, "live", _table(14.0, np.nan), team_ids, 10000, NOW, "v2")

    assert rows(db_conn, "SELECT round, player_id, expected_total, p_win, ineligible, model_version "
                         "FROM brownlow_projections ORDER BY round, player_id") == [
        (1, "a", 12.0, 0.8, False, "v1"), (1, "b", 10.0, 0.2, False, "v1"),
        (2, "a", 14.0, 0.8, False, "v2"), (2, "b", 10.0, None, True, "v2")]


def test_replacing_backtest_rows_leaves_live_rows(db_conn):
    team_ids = _setup(db_conn)
    replace_round(db_conn, 2027, 1, "live", _table(12.0), team_ids, 10000, NOW, "v1")
    replace_backtest(db_conn, [(2025, 1, _table(9.0)), (2025, 2, _table(9.5))], team_ids, 10000, NOW, "bt")
    replace_backtest(db_conn, [(2026, 1, _table(8.0))], team_ids, 10000, NOW, "bt")

    assert rows(db_conn, "SELECT season, round, source, count(*) FROM brownlow_projections "
                         "GROUP BY season, round, source ORDER BY season, round") == [
        (2026, 1, "backtest", 2), (2027, 1, "live", 2)]


START = datetime(2025, 3, 13, 8, 30, tzinfo=timezone.utc)


def test_readers_return_a_seasons_inputs(db_conn):
    team_ids, venue_ids = load_fixtures(db_conn, [fixture_game("f1", START),
                                                  fixture_game("f2", START.replace(day=20), "Carlton", "Sydney")])
    replace_matches(db_conn, [played_match(1, date(2025, 3, 13))], team_ids, venue_ids)
    with db_conn, db_conn.cursor() as cur:
        cur.execute("UPDATE fixtures SET match_id = 'afltables-1' WHERE id = 'f1'")
        cur.execute("INSERT INTO players (id, given_name, surname) VALUES ('s1', 'Isaac', 'Heeney'), "
                    "('g1', 'Max', 'Holmes')")
        cur.execute("INSERT INTO player_matches (match_id, player_id, team_id, brownlow_votes) VALUES "
                    "('afltables-1', 's1', %s, 3), ('afltables-1', 'g1', %s, 0)",
                    (team_ids["Sydney"], team_ids["Geelong"]))
    replace_backtest_estimates(db_conn, [Estimate("f1", "s1", ESTIMATE_BACKTEST, 0.6, 0.2, 0.1, 2.3, "bt"),
                                         Estimate("f1", "g1", ESTIMATE_BACKTEST, 0.1, 0.2, 0.3, 1.0, "bt")])

    apps = read_appearances(db_conn, 2025, 2025)
    assert sorted(zip(apps["player_id"], apps["team"], apps["round_number"])) == [
        ("g1", "Geelong", 1), ("s1", "Sydney", 1)]
    est = read_estimates(db_conn, 2025, ESTIMATE_BACKTEST)
    assert est.columns.tolist() == ["match_id", "player_id", "p3", "p2", "p1", "expected_votes"]
    assert sorted(zip(est["match_id"], est["player_id"], est["p2"], est["p1"], est["expected_votes"])) == [
        ("afltables-1", "g1", 0.2, 0.3, 1.0), ("afltables-1", "s1", 0.2, 0.1, 2.3)]
    assert read_unplayed(db_conn, 2025) == [("f2", "Carlton", "Sydney")]
    votes = read_actual_votes(db_conn, 2025, 2025)
    assert sorted(zip(votes["player_id"], votes["votes"])) == [("g1", 0), ("s1", 3)]
    assert season_counted(db_conn, 2025) and not season_counted(db_conn, 2026)
    assert latest_live_season(db_conn) is None


def test_live_projection_writes_the_latest_round(db_conn):
    team_ids, venue_ids = load_fixtures(db_conn, [fixture_game("f1", START),
                                                  fixture_game("f2", START.replace(day=20), "Geelong", "Sydney")])
    replace_matches(db_conn, [played_match(1, date(2025, 3, 13))], team_ids, venue_ids)
    squads = {"Sydney": ["s1", "s2", "s3"], "Geelong": ["g1", "g2", "g3"]}
    with db_conn, db_conn.cursor() as cur:
        cur.execute("UPDATE fixtures SET match_id = 'afltables-1' WHERE id = 'f1'")
        for team, ids in squads.items():
            for pid in ids:
                cur.execute("INSERT INTO players (id, given_name, surname) VALUES (%s, 'X', %s)", (pid, pid))
                cur.execute("INSERT INTO player_matches (match_id, player_id, team_id) VALUES ('afltables-1', %s, %s)",
                            (pid, team_ids[team]))
    expected = dict(zip(["s1", "s2", "s3", "g1", "g2", "g3"], [2.0, 1.5, 1.0, 0.8, 0.4, 0.3]))
    insert_live_estimates(db_conn, [Estimate("f1", pid, ESTIMATE_LIVE, e / 6, 0.1, 0.1, e, "v1")
                                    for pid, e in expected.items()])

    run = project_live(db_conn, team_ids, NOW, sims=500)

    assert (run.season, run.round) == (2025, 1)
    stored = rows(db_conn, "SELECT round, source, count(*), sum(expected_total) FROM brownlow_projections "
                           "GROUP BY round, source")
    assert stored[0][:3] == (1, "live", 6)
    assert stored[0][3] == pytest.approx(12.0)     # played game + f2, 6 votes each


def test_no_live_projection_without_live_estimates(db_conn):
    team_ids, _ = load_fixtures(db_conn, [fixture_game("f1", START)])
    assert project_live(db_conn, team_ids, NOW, sims=10) is None


def test_no_live_projection_once_the_season_is_counted(db_conn):
    team_ids, venue_ids = load_fixtures(db_conn, [fixture_game("f1", START)])
    replace_matches(db_conn, [played_match(1, date(2025, 3, 13))], team_ids, venue_ids)
    with db_conn, db_conn.cursor() as cur:
        cur.execute("UPDATE fixtures SET match_id = 'afltables-1' WHERE id = 'f1'")
        cur.execute("INSERT INTO players (id, given_name, surname) VALUES ('s1', 'Isaac', 'Heeney')")
        cur.execute("INSERT INTO player_matches (match_id, player_id, team_id, brownlow_votes) VALUES "
                    "('afltables-1', 's1', %s, 3)", (team_ids["Sydney"],))
    insert_live_estimates(db_conn, [Estimate("f1", "s1", ESTIMATE_LIVE, 0.6, 0.2, 0.1, 2.3, "v1")])
    assert latest_live_season(db_conn) == 2025 and season_counted(db_conn, 2025)
    assert project_live(db_conn, team_ids, NOW, sims=10) is None


def _add_players(conn, team_ids, match_id: str, squads: dict[str, list[str]]) -> None:
    with conn, conn.cursor() as cur:
        for team, ids in squads.items():
            for pid in ids:
                cur.execute("INSERT INTO players (id, given_name, surname) VALUES (%s, 'X', %s) "
                            "ON CONFLICT DO NOTHING", (pid, pid))
                cur.execute("INSERT INTO player_matches (match_id, player_id, team_id) VALUES (%s, %s, %s)",
                            (match_id, pid, team_ids[team]))


def _link(conn, fixture_id: str, match_id: str) -> None:
    with conn, conn.cursor() as cur:
        cur.execute("UPDATE fixtures SET match_id = %s WHERE id = %s", (match_id, fixture_id))


def _estimates(squad: list[str], fixture_id: str) -> list[Estimate]:
    expected = [2.0, 1.5, 1.0, 0.8, 0.4, 0.3]
    return [Estimate(fixture_id, pid, ESTIMATE_LIVE, e / 6, 0.1, 0.1, e, "v1") for pid, e in zip(squad, expected)]


def test_a_linked_game_without_player_stats_is_still_unplayed(db_conn):
    team_ids, venue_ids = load_fixtures(db_conn, [fixture_game("f1", START)])
    replace_matches(db_conn, [played_match(1, date(2025, 3, 13))], team_ids, venue_ids)
    _link(db_conn, "f1", "afltables-1")

    assert read_unplayed(db_conn, 2025) == [("f1", "Sydney", "Geelong")]


def test_live_projection_labels_the_latest_played_round(db_conn):
    team_ids, venue_ids = load_fixtures(db_conn, [
        fixture_game("f1", START), fixture_game("f2", START.replace(day=20), "Carlton", "Essendon", round_number=2),
        fixture_game("f3", START.replace(day=27), round_number=3)])
    replace_matches(db_conn, [played_match(1, date(2025, 3, 13)),
                              replace(played_match(2, date(2025, 3, 20), "Carlton", "Essendon"), round_number=2)],
                    team_ids, venue_ids)
    _link(db_conn, "f1", "afltables-1")
    _link(db_conn, "f2", "afltables-2")
    first = ["s1", "s2", "s3", "g1", "g2", "g3"]
    _add_players(db_conn, team_ids, "afltables-1", {"Sydney": first[:3], "Geelong": first[3:]})
    _add_players(db_conn, team_ids, "afltables-2", {"Carlton": ["c1", "c2", "c3"], "Essendon": ["e1", "e2", "e3"]})
    insert_live_estimates(db_conn, _estimates(first, "f1"))
    with db_conn, db_conn.cursor() as cur:
        cur.execute("INSERT INTO players (id, given_name, surname) VALUES ('a', 'A', 'A'), ('b', 'B', 'B')")
    replace_round(db_conn, 2025, 1, "live", _table(12.0), team_ids, 10, NOW, "old")

    run = project_live(db_conn, team_ids, NOW, sims=200)

    assert (run.season, run.round) == (2025, 2)    # round 2 is played, awaiting coaches votes
    assert rows(db_conn, "SELECT round, count(*), max(model_version) FROM brownlow_projections "
                         "GROUP BY round ORDER BY round") == [(1, 2, "old"), (2, len(run.table), "v1")]


def test_live_projection_covers_a_club_yet_to_play(db_conn):
    team_ids, venue_ids = load_fixtures(db_conn, [
        fixture_game("f1", START), fixture_game("f2", START.replace(day=20), "Carlton", "Sydney", round_number=2)])
    replace_matches(db_conn, [played_match(1, date(2025, 3, 13)),
                              played_match(9, date(2024, 5, 1), "Carlton", "Geelong")], team_ids, venue_ids)
    _link(db_conn, "f1", "afltables-1")
    first = ["s1", "s2", "s3", "g1", "g2", "g3"]
    _add_players(db_conn, team_ids, "afltables-1", {"Sydney": first[:3], "Geelong": first[3:]})
    _add_players(db_conn, team_ids, "afltables-9", {"Carlton": ["c1", "c2", "c3"], "Geelong": ["g1", "g2", "g3"]})
    insert_live_estimates(db_conn, _estimates(first, "f1"))

    run = project_live(db_conn, team_ids, NOW, sims=200)

    assert {"c1", "c2", "c3"} <= set(run.table["player_id"])


def test_live_projection_refuses_an_unlinked_played_game(db_conn):
    team_ids, venue_ids = load_fixtures(db_conn, [fixture_game("f1", START),
                                                  fixture_game("f2", START.replace(day=20), "Geelong", "Sydney")])
    replace_matches(db_conn, [played_match(1, date(2025, 3, 13))], team_ids, venue_ids)
    _add_players(db_conn, team_ids, "afltables-1", {"Sydney": ["s1", "s2", "s3"], "Geelong": ["g1", "g2", "g3"]})
    insert_live_estimates(db_conn, _estimates(["s1", "s2", "s3", "g1", "g2", "g3"], "f1"))   # f1 never linked

    with pytest.raises(ValueError, match="load_fixture.py"):
        project_live(db_conn, team_ids, NOW, sims=10)


def test_model_version_is_the_newest(db_conn):
    team_ids, venue_ids = load_fixtures(db_conn, [fixture_game("f1", START)])
    replace_matches(db_conn, [played_match(1, date(2025, 3, 13))], team_ids, venue_ids)
    _link(db_conn, "f1", "afltables-1")
    _add_players(db_conn, team_ids, "afltables-1", {"Sydney": ["s1", "s2"]})
    insert_live_estimates(db_conn, [Estimate("f1", "s1", ESTIMATE_LIVE, 0.6, 0.2, 0.1, 2.3, "v1"),
                                    Estimate("f1", "s2", ESTIMATE_LIVE, 0.2, 0.2, 0.1, 1.0, "v2")])

    assert read_model_version(db_conn, 2025, ESTIMATE_LIVE) == "v2"
    with pytest.raises(ValueError):
        read_model_version(db_conn, 2024, ESTIMATE_LIVE)


def test_backtest_win_probabilities_give_each_club_its_side(db_conn):
    team_ids, venue_ids = load_fixtures(db_conn, [fixture_game("f1", START)])
    replace_matches(db_conn, [played_match(1, date(2025, 3, 13))], team_ids, venue_ids)
    _link(db_conn, "f1", "afltables-1")
    with db_conn, db_conn.cursor() as cur:
        cur.execute("INSERT INTO predictions (fixture_id, source, model_version, home_elo, away_elo, home_vai, "
                    "away_vai, tip_team_id, home_win_prob, pred_home_margin, predicted_at) "
                    "VALUES ('f1', 'backtest', 'm', 1500, 1500, 0, 0, %s, 0.7, 10, now())", (team_ids["Sydney"],))

    probs = read_backtest_win_probs(db_conn, 2025, 2025)

    assert probs["afltables-1"]["Sydney"] == pytest.approx(0.7)
    assert probs["afltables-1"]["Geelong"] == pytest.approx(0.3)
