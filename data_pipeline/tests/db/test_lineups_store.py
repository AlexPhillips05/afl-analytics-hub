from dataclasses import replace
from datetime import date, datetime, timedelta, timezone

from db.lineups import read_club_lists, read_fixture_rounds, read_round_labels, read_player_names, read_round_chances
from db.matches import replace_matches
from tests.db.helpers import fixture_game, load_fixtures, played_match

NOW = datetime(2027, 3, 20, tzinfo=timezone.utc)


def test_round_chances_and_player_names(db_conn):
    team_ids, _ = load_fixtures(db_conn, [fixture_game("f1", NOW + timedelta(days=2))])
    with db_conn, db_conn.cursor() as cur:
        cur.execute("INSERT INTO players (id, given_name, surname) VALUES ('p1', 'Nick', 'Daicos')")
        cur.execute("""INSERT INTO fantasy_round_projections (season, round, player_id, team_id, fixture_id,
                       chance_of_playing) VALUES (2027, 1, 'p1', %s, 'f1', 0.8), (2027, 2, 'p1', %s, NULL, 0.9)""",
                    (team_ids["Sydney"], team_ids["Sydney"]))
    frame = read_round_chances(db_conn)
    assert frame.values.tolist() == [["f1", "Sydney", "p1", 0.8]]     # byes (no fixture) left out
    assert read_player_names(db_conn) == {"p1": "Nick Daicos"}


def test_fixture_rounds(db_conn):
    load_fixtures(db_conn, [fixture_game("f1", NOW + timedelta(days=2))])
    assert read_fixture_rounds(db_conn, ["f1", "nope"]) == {"f1": (2027, 1)}
    assert read_fixture_rounds(db_conn, []) == {}


def test_club_lists_and_round_labels(db_conn):
    team_ids, venue_ids = load_fixtures(db_conn, [fixture_game("f1", NOW + timedelta(days=2))])
    replace_matches(db_conn, [played_match(7, date(2027, 3, 1))], team_ids, venue_ids)
    with db_conn, db_conn.cursor() as cur:
        cur.execute("INSERT INTO players (id, given_name, surname) VALUES ('p1', 'A', 'B'), ('p2', 'C', 'D')")
        cur.execute("INSERT INTO club_lists (season, team_id, player_id) VALUES (2027, %s, 'p1'), (2027, %s, 'p2'), "
                    "(2026, %s, 'p1')", (team_ids["Sydney"], team_ids["Sydney"], team_ids["Geelong"]))
    assert read_club_lists(db_conn) == {(2027, "Sydney"): {"p1", "p2"}, (2026, "Geelong"): {"p1"}}
    assert read_round_labels(db_conn) == {"afltables-7": "R1"}


def test_round_labels_are_official_rounds(db_conn):
    team_ids, venue_ids = load_fixtures(db_conn, [fixture_game("f1", NOW + timedelta(days=2))])
    opening = replace(played_match(1, date(2026, 3, 5)), round_number=0, round_code="R1")
    late = replace(played_match(2, date(2026, 8, 20)), round_number=24, round_code="R25")
    final = replace(played_match(3, date(2026, 9, 5)), round_number=25, round_code="QF", is_final=True)
    replace_matches(db_conn, [opening, late, final], team_ids, venue_ids)
    assert read_round_labels(db_conn) == {"afltables-1": "OR", "afltables-2": "R24", "afltables-3": "QF"}
