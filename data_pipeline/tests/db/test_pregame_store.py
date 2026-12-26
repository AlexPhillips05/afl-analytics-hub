from datetime import date, datetime, timezone

from pregame_times import todays_starts
from tests.db.helpers import fixture_game, load_fixtures


def test_todays_starts_uses_the_perth_date_and_skips_unconfirmed(db_conn):
    load_fixtures(db_conn, [
        fixture_game("today", datetime(2027, 3, 5, 8, 40, tzinfo=timezone.utc)),                 # 4:40pm 5 Mar
        fixture_game("early", datetime(2027, 3, 4, 23, 30, tzinfo=timezone.utc),                 # 7:30am 5 Mar
                     home="Carlton", away="Essendon"),
        fixture_game("tomorrow", datetime(2027, 3, 5, 16, 30, tzinfo=timezone.utc),              # 12:30am 6 Mar
                     home="Richmond", away="Hawthorn"),
        fixture_game("unconfirmed", datetime(2027, 3, 5, 9, 40, tzinfo=timezone.utc),
                     home="Collingwood", away="Melbourne", time_confirmed=False),
    ])
    assert sorted(todays_starts(db_conn, date(2027, 3, 5))) == [
        datetime(2027, 3, 4, 23, 30, tzinfo=timezone.utc), datetime(2027, 3, 5, 8, 40, tzinfo=timezone.utc)]
