import dataclasses
from datetime import date, datetime, timedelta, timezone

from db.fixtures import link_matches
from db.matches import replace_matches
from db.predictions import lock_started, read_upcoming_fixtures, replace_backtest, replace_elo_current, upsert_live
from db.reference import sync_reference_data
from predictions.build import BACKTEST, LIVE, Prediction
from tests.db.helpers import fixture_game, load_fixtures, played_match, rows

NOW = datetime(2027, 3, 20, 0, 0, tzinfo=timezone.utc)


def _pred(fid, source=LIVE, prob=0.6, version="v1"):
    return Prediction(fixture_id=fid, source=source, model_version=version, home_elo=1550.0, away_elo=1500.0,
                      home_vai=20.0, away_vai=0.0, tip_team="Sydney", home_win_prob=prob, pred_home_margin=8.0)


def test_live_predictions_refresh_until_locked_then_never_change(db_conn):
    future, started = NOW + timedelta(days=2), NOW - timedelta(hours=1)
    team_ids, _ = load_fixtures(db_conn, [fixture_game("future", future), fixture_game("started", started)])
    upsert_live(db_conn, [_pred("future", prob=0.6), _pred("started", prob=0.6)], team_ids, NOW - timedelta(days=1))

    assert lock_started(db_conn, NOW) == 1
    stored = upsert_live(db_conn, [_pred("future", prob=0.7), _pred("started", prob=0.9)], team_ids, NOW)

    assert stored == 1
    assert rows(db_conn, "SELECT fixture_id, home_win_prob, locked_at FROM predictions ORDER BY fixture_id") == [
        ("future", 0.7, None), ("started", 0.6, NOW)]
    assert [r[0] for r in read_upcoming_fixtures(db_conn, NOW)] == ["future"]


def test_a_result_locks_a_tip_even_before_its_listed_start_time(db_conn):
    provisional = datetime(2026, 3, 23, 2, 0, tzinfo=timezone.utc)      # placeholder Monday; really played the 19th
    team_ids, venue_ids = load_fixtures(db_conn, [fixture_game("f1", provisional, local_date=date(2026, 3, 19))])
    upsert_live(db_conn, [_pred("f1")], team_ids, datetime(2026, 3, 18, tzinfo=timezone.utc))
    replace_matches(db_conn, [played_match(1, date(2026, 3, 19))], team_ids, venue_ids)
    link_matches(db_conn)

    assert lock_started(db_conn, datetime(2026, 3, 20, tzinfo=timezone.utc)) == 1
    assert read_upcoming_fixtures(db_conn, datetime(2026, 3, 20, tzinfo=timezone.utc)) == []


def test_rebuilding_matches_keeps_predictions(db_conn):
    team_ids, venue_ids = load_fixtures(db_conn, [fixture_game("f1", datetime(2026, 3, 19, 8, 30, tzinfo=timezone.utc))])
    replace_matches(db_conn, [played_match(1, date(2026, 3, 19))], team_ids, venue_ids)
    link_matches(db_conn)
    replace_backtest(db_conn, [_pred("f1", BACKTEST)], team_ids, {"f1": NOW}, NOW)

    replace_matches(db_conn, [played_match(1, date(2026, 3, 19))], team_ids, venue_ids)     # load_matches.py again

    assert rows(db_conn, "SELECT fixture_id, source FROM predictions") == [("f1", "backtest")]


def test_replace_backtest_keeps_live_rows(db_conn):
    team_ids, _ = load_fixtures(db_conn, [fixture_game("f1", NOW + timedelta(days=1)),
                                          fixture_game("f2", NOW + timedelta(days=2))])
    upsert_live(db_conn, [_pred("f1")], team_ids, NOW)
    replace_backtest(db_conn, [_pred("f1", BACKTEST), _pred("f2", BACKTEST)], team_ids, {"f1": NOW, "f2": NOW}, NOW)

    replace_backtest(db_conn, [_pred("f2", BACKTEST, version="v2")], team_ids, {"f2": NOW}, NOW)

    assert rows(db_conn, "SELECT fixture_id, source, model_version FROM predictions ORDER BY 1, 2") == [
        ("f1", "live", "v1"), ("f2", "backtest", "v2")]


def test_replace_elo_current_skips_names_not_in_teams(db_conn):
    team_ids, _ = sync_reference_data(db_conn)

    assert replace_elo_current(db_conn, {"Sydney": 1600.0, "Fitzroy": 1400.0}, team_ids, date(2026, 9, 26), "T") == 1
    assert replace_elo_current(db_conn, {"Geelong": 1550.0}, team_ids, date(2026, 9, 26), "T") == 1
    assert rows(db_conn, "SELECT t.name, e.rating FROM elo_current e JOIN teams t ON t.id = e.team_id") == [
        ("Geelong", 1550.0)]


def test_lineup_fields_are_stored(db_conn):
    team_ids, _ = load_fixtures(db_conn, [fixture_game("f1", NOW + timedelta(days=1))])
    p = Prediction(fixture_id="f1", source=LIVE, model_version="v", home_elo=1550.0, away_elo=1500.0, home_vai=20.0,
                   away_vai=0.0, tip_team="Sydney", home_win_prob=0.6, pred_home_margin=8.0, home_lineup=-12.5,
                   away_lineup=3.0, lineup_source="expected",
                   lineup_notes=[{"team": "Sydney", "player": "A B", "change": "out", "elo": -9.1}])
    upsert_live(db_conn, [p], team_ids, NOW)
    assert rows(db_conn, "SELECT home_lineup, away_lineup, lineup_source, lineup_notes FROM predictions") == [
        (-12.5, 3.0, "expected", [{"team": "Sydney", "player": "A B", "change": "out", "elo": -9.1}])]


def test_a_locked_rows_lineup_columns_are_untouched_by_upsert_live(db_conn):
    team_ids, _ = load_fixtures(db_conn, [fixture_game("f1", NOW - timedelta(hours=1))])
    first = Prediction(fixture_id="f1", source=LIVE, model_version="v", home_elo=1550.0, away_elo=1500.0,
                       home_vai=20.0, away_vai=0.0, tip_team="Sydney", home_win_prob=0.6, pred_home_margin=8.0,
                       home_lineup=-12.5, away_lineup=3.0, lineup_source="sheet", lineup_notes=[])
    upsert_live(db_conn, [first], team_ids, NOW - timedelta(days=1))
    assert lock_started(db_conn, NOW) == 1
    later = Prediction(fixture_id="f1", source=LIVE, model_version="v2", home_elo=1550.0, away_elo=1500.0,
                       home_vai=20.0, away_vai=0.0, tip_team="Geelong", home_win_prob=0.4, pred_home_margin=-8.0,
                       home_lineup=9.0, away_lineup=-9.0, lineup_source="expected",
                       lineup_notes=[{"team": "Sydney", "player": "A B", "change": "out", "elo": -9.1}])
    assert upsert_live(db_conn, [later], team_ids, NOW) == 0
    assert rows(db_conn, "SELECT home_lineup, away_lineup, lineup_source, lineup_notes, model_version FROM predictions") \
        == [(-12.5, 3.0, "sheet", [], "v")]


def test_predicted_scores_are_stored_and_a_locked_tip_keeps_its_own(db_conn):
    team_ids, _ = load_fixtures(db_conn, [fixture_game("f1", NOW - timedelta(hours=1)),
                                          fixture_game("f2", NOW + timedelta(days=1))])
    first = [dataclasses.replace(_pred(f), pred_total=170.5, margin_spread=42.5, rain_points=11.5) for f in ("f1", "f2")]
    upsert_live(db_conn, first, team_ids, NOW - timedelta(days=1))
    lock_started(db_conn, NOW)
    upsert_live(db_conn, [dataclasses.replace(p, pred_total=150.0) for p in first], team_ids, NOW)
    assert rows(db_conn, "SELECT fixture_id, pred_total, margin_spread, rain_points FROM predictions ORDER BY 1") == [
        ("f1", 170.5, 42.5, 11.5), ("f2", 150.0, 42.5, 11.5)]
