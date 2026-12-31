from datetime import datetime, timedelta, timezone

import numpy as np
import pandas as pd

from db.fantasy_projections import (last_completed_round, read_remaining_schedule, replace_backtest_projections,
                                    replace_round_projections, replace_season_projections)
from fantasy_projection.season import SEASON_ROW_COLUMNS
from tests.db.helpers import fixture_game, load_fixtures, rows

NOW = datetime(2027, 3, 18, tzinfo=timezone.utc)


def _season_rows(pid="a"):
    return pd.DataFrame([{"player_id": pid, "team": "Sydney", "games_so_far": 0, "avg_so_far": np.nan,
                          "expected_games_remaining": 20.5, "expected_rest_avg": 95.0, "expected_season_avg": 95.0,
                          "expected_season_total": 1947.5, "season_avg_p10": 80.0, "season_avg_p90": 108.0,
                          "season_total_p10": 1500.0, "season_total_p90": 2300.0, "chance_next": 0.9,
                          "remaining_rounds": 24, "p_avg_100": 0.42}])[list(SEASON_ROW_COLUMNS)]


def _setup(conn):
    team_ids, _ = load_fixtures(conn, [fixture_game("f1", NOW + timedelta(days=2)),
                                       fixture_game("f2", NOW + timedelta(days=9), round_number=2,
                                                    round_name="Round 2", home="Geelong", away="Sydney")])
    with conn, conn.cursor() as cur:
        cur.execute("INSERT INTO players (id, given_name, surname) VALUES ('a', 'Errol', 'Gulden'), ('b', 'X', 'Y')")
    return team_ids


def test_season_rows_live_and_backtest(db_conn):
    team_ids = _setup(db_conn)
    replace_season_projections(db_conn, 2027, -1, "live", _season_rows(), team_ids, 2000, "v1")
    replace_season_projections(db_conn, 2027, -1, "live", _season_rows("b"), team_ids, 2000, "v2")
    replace_backtest_projections(db_conn, _season_rows().assign(season=2026, after_round=3), team_ids, 2000, "bt")
    assert rows(db_conn, "SELECT season, after_round, source, player_id, model_version "
                         "FROM fantasy_season_projections ORDER BY source, player_id") == [
        (2026, 3, "backtest", "a", "bt"), (2027, -1, "live", "b", "v2")]
    assert rows(db_conn, "SELECT p_avg_100 FROM fantasy_season_projections WHERE source = 'live'") == [(0.42,)]


def test_round_rows_and_schedule(db_conn):
    team_ids = _setup(db_conn)
    rr = pd.DataFrame({"player_id": ["a", "a"], "team": ["Sydney", "Sydney"], "round_number": [1, 2],
                       "game_key": ["f1", None], "opponent": ["Geelong", None], "chance": [0.9, 0.0],
                       "expected_score": [95.0, np.nan], "score_sd": [25.0, np.nan]})
    replace_round_projections(db_conn, 2027, rr, team_ids)
    assert rows(db_conn, "SELECT round, fixture_id, opponent_id IS NULL FROM fantasy_round_projections "
                         "ORDER BY round") == [(1, "f1", False), (2, None, True)]
    sched = read_remaining_schedule(db_conn, 2027)
    assert sched["game_key"].tolist() == ["f1", "f2"] and sched["home_team"].tolist() == ["Sydney", "Geelong"]
    assert last_completed_round(db_conn, 2027) == -1
