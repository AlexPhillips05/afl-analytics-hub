from datetime import datetime, timezone

from db.ratings import replace_rating_scale, replace_season_ratings
from db.reference import sync_reference_data
from tests.db.helpers import rows

NOW = datetime(2027, 3, 20, tzinfo=timezone.utc)


def test_rating_scale_is_one_row_replaced_each_run(db_conn):
    replace_rating_scale(db_conn, 0.128, "margin_model", NOW)
    replace_rating_scale(db_conn, 0.104, "elo_implied", NOW)

    assert rows(db_conn, "SELECT id, points_per_elo, source FROM rating_scale") == [(1, 0.104, "elo_implied")]


def test_season_ratings_replace_every_row_and_skip_unknown_names(db_conn):
    team_ids, _ = sync_reference_data(db_conn)

    assert replace_season_ratings(db_conn, 2026, {"Sydney": 1600.0}, team_ids) == 1
    assert replace_season_ratings(db_conn, 2027, {"Geelong": 1550.0, "Fitzroy": 1400.0}, team_ids) == 1
    assert rows(db_conn, "SELECT s.season, t.name, s.rating FROM elo_season_ratings s "
                         "JOIN teams t ON t.id = s.team_id") == [(2027, "Geelong", 1550.0)]


def test_no_fixtured_season_stores_nothing(db_conn):
    team_ids, _ = sync_reference_data(db_conn)
    replace_season_ratings(db_conn, 2027, {"Geelong": 1550.0}, team_ids)

    assert replace_season_ratings(db_conn, None, {}, team_ids) == 0
    assert rows(db_conn, "SELECT count(*) FROM elo_season_ratings") == [(0,)]
