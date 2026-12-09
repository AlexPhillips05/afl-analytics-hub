from datetime import date, datetime, timedelta, timezone

import pytest

from db.fixtures import link_matches
from db.ladder import latest_fixture_season, mean_total, read_ladder_inputs, replace_projections
from db.matches import replace_matches
from db.predictions import upsert_live
from ladder.simulate import Projection, Remaining
from ladder.standings import Game
from predictions.build import LIVE, Prediction
from tests.db.helpers import fixture_game, load_fixtures, played_match, rows

NOW = datetime(2027, 3, 20, tzinfo=timezone.utc)


def _pred(fid, prob=0.6, margin=8.0, tip="Sydney"):
    return Prediction(fixture_id=fid, source=LIVE, model_version="v1", home_elo=1550.0, away_elo=1500.0,
                      home_vai=20.0, away_vai=0.0, tip_team=tip, home_win_prob=prob, pred_home_margin=margin)


def _setup(db_conn):
    """2026: one played game (for the mean total). 2027: one played, one predicted, a final (ignored)."""
    played26 = datetime(2026, 3, 19, 8, 30, tzinfo=timezone.utc)
    played27 = datetime(2027, 3, 17, 8, 30, tzinfo=timezone.utc)
    games = [fixture_game("F26", played26), fixture_game("F27a", played27),
             fixture_game("F27b", NOW + timedelta(days=2), home="West Coast", away="Footscray", venue="Perth Stadium"),
             fixture_game("F27GF", NOW + timedelta(days=200), is_final=True, round_name="Grand Final")]
    team_ids, venue_ids = load_fixtures(db_conn, games)
    replace_matches(db_conn, [played_match(1, date(2026, 3, 19)), played_match(2, date(2027, 3, 17))],
                    team_ids, venue_ids)
    link_matches(db_conn)
    upsert_live(db_conn, [_pred("F27b", prob=0.55, margin=3.0, tip="West Coast")], team_ids, NOW)
    return team_ids


def test_reads_played_and_remaining_home_and_away_games(db_conn):
    _setup(db_conn)

    inputs = read_ladder_inputs(db_conn, 2027)

    assert inputs.played == [Game("Sydney", "Geelong", 80, 71)]       # played_match: 12.8 v 10.11
    assert inputs.remaining == [Remaining("West Coast", "Footscray", 0.55, 3.0)]
    assert inputs.teams == ["Footscray", "Geelong", "Sydney", "West Coast"]
    assert inputs.as_of == date(2027, 3, 17)
    assert latest_fixture_season(db_conn) == 2027
    assert mean_total(db_conn, 2027) == 151.0


def test_an_unpredicted_fixture_is_an_error(db_conn):
    _setup(db_conn)
    load_fixtures(db_conn, [fixture_game("F27c", NOW + timedelta(days=9), home="Geelong", away="Sydney")])

    with pytest.raises(ValueError, match="F27c"):
        read_ladder_inputs(db_conn, 2027)


def test_projections_replace_the_seasons_rows(db_conn):
    team_ids = _setup(db_conn)
    first = [Projection("Sydney", 15.0, 60.0, 110.0, 0.9, 0.5, 0.2, (0.2, 0.8))]
    second = [Projection("Geelong", 12.0, 48.0, 101.5, 0.6, 0.3, 0.1, (0.1, 0.9))]

    replace_projections(db_conn, 2027, first, team_ids, date(2027, 3, 17), 10_000, NOW)
    assert replace_projections(db_conn, 2027, second, team_ids, date(2027, 3, 17), 10_000, NOW) == 1

    assert rows(db_conn, "SELECT t.name, p.season, p.p_finals, p.positions, p.simulations FROM ladder_projections p "
                         "JOIN teams t ON t.id = p.team_id") == [("Geelong", 2027, 0.6, [0.1, 0.9], 10_000)]
