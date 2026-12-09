from datetime import date, datetime, timedelta, timezone

from db.fixtures import link_matches, unlinked_played, upsert_fixtures
from db.matches import replace_matches
from tests.db.helpers import fixture_game, load_fixtures, played_match, rows


def test_upsert_fixtures_inserts_then_updates_without_duplicates(db_conn):
    start = datetime(2027, 3, 17, 8, 30, tzinfo=timezone.utc)
    team_ids, venue_ids = load_fixtures(db_conn, [fixture_game("f1", start)])

    upsert_fixtures(db_conn, [fixture_game("f1", start + timedelta(hours=2), venue=None)], team_ids, venue_ids)

    assert rows(db_conn, "SELECT id, start_time, venue_id FROM fixtures") == [("f1", start + timedelta(hours=2), None)]


def test_link_matches_uses_season_teams_and_local_date(db_conn):
    team_ids, venue_ids = load_fixtures(db_conn, [
        fixture_game("same-day", datetime(2026, 3, 19, 8, 30, tzinfo=timezone.utc)),
        fixture_game("other-day", datetime(2026, 3, 26, 8, 30, tzinfo=timezone.utc)),
    ])
    replace_matches(db_conn, [played_match(1, date(2026, 3, 19))], team_ids, venue_ids)

    assert link_matches(db_conn) == 1
    assert rows(db_conn, "SELECT id, match_id FROM fixtures ORDER BY id") == [
        ("other-day", None), ("same-day", "afltables-1")]
    assert unlinked_played(db_conn) == []                         # other-day is after the latest result


def test_rebuilding_matches_keeps_fixtures_and_relinks(db_conn):
    team_ids, venue_ids = load_fixtures(db_conn, [fixture_game("f1", datetime(2026, 3, 19, 8, 30, tzinfo=timezone.utc))])
    replace_matches(db_conn, [played_match(1, date(2026, 3, 19))], team_ids, venue_ids)
    link_matches(db_conn)

    replace_matches(db_conn, [played_match(1, date(2026, 3, 19))], team_ids, venue_ids)     # load_matches.py again

    assert rows(db_conn, "SELECT id, match_id FROM fixtures") == [("f1", None)]
    assert link_matches(db_conn) == 1
