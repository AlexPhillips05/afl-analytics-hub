from datetime import date, datetime, timezone

import pytest

from db.weather import read_fixture_days, read_raw_weather, replace_fixture_weather
from tests.db.helpers import fixture_game, load_fixtures, rows
from weather.link import fixture_weather


def test_raw_rows_fixture_days_and_replace(db_conn):
    load_fixtures(db_conn, [fixture_game("f1", datetime(2026, 4, 1, 9, 0, tzinfo=timezone.utc)),
                            fixture_game("f2", datetime(2026, 4, 8, 9, 0, tzinfo=timezone.utc))])
    with db_conn, db_conn.cursor() as cur:
        cur.execute("""INSERT INTO raw_venue_weather (venue, date, kind, rain_mm, wind_kmh) VALUES
                       ('S.C.G.', '2026-04-01', 'observed', 12.5, 30), ('S.C.G.', '2026-04-01', 'forecast', 4, 20)""")
    raw = read_raw_weather(db_conn)
    assert len(raw) == 2
    days = read_fixture_days(db_conn)
    assert sorted(days["fixture_id"]) == ["f1", "f2"] and set(days["venue"]) == {"S.C.G."}

    assert replace_fixture_weather(db_conn, fixture_weather(days, raw)) == 1      # f2's day has no weather
    assert replace_fixture_weather(db_conn, fixture_weather(days, raw)) == 1      # replaces, never appends
    ((fid, kind, rain, wind),) = rows(db_conn, "SELECT fixture_id, kind, rain_mm, wind_kmh FROM fixture_weather")
    assert (fid, kind) == ("f1", "observed")
    assert (rain, wind) == (pytest.approx(12.5), pytest.approx(30.0))


def test_wet_scores_touch_backtest_rows_and_live_rows_still_to_start_only(db_conn):
    from db.weather import read_wet_candidates, write_wet_scores

    now = datetime(2027, 3, 20, tzinfo=timezone.utc)
    load_fixtures(db_conn, [fixture_game("past", datetime(2027, 3, 19, 9, 0, tzinfo=timezone.utc)),
                            fixture_game("next", datetime(2027, 3, 26, 9, 0, tzinfo=timezone.utc))])
    stats = "10, 8, 5, 4, 1, 1, 0, 1, 1"
    with db_conn, db_conn.cursor() as cur:
        cur.execute("INSERT INTO players (id, given_name, surname) VALUES ('p1', 'A', 'B')")
        for fid, source in (("past", "live"), ("next", "live"), ("past", "backtest")):
            cur.execute(f"""INSERT INTO fantasy_estimates (fixture_id, player_id, source, status, position, expected_tog,
                            kicks, handballs, marks, tackles, frees_for, frees_against, hitouts, goals, behinds,
                            expected_score, p10, p50, p90, model_version, wet_expected_score)
                            VALUES ('{fid}', 'p1', '{source}', 'selected', NULL, 80, {stats}, 90, 70, 90, 110, 'v',
                            {'50' if fid == 'past' and source == 'live' else 'NULL'})""")
        cur.execute("INSERT INTO fixture_weather (fixture_id, kind, rain_mm) VALUES ('past', 'observed', 8), ('next', 'forecast', 20)")
    cand = read_wet_candidates(db_conn, now)
    assert sorted(zip(cand["fixture_id"], cand["source"])) == [("next", "live"), ("past", "backtest")]
    assert dict(zip(cand["fixture_id"], cand["rain_mm"])) == {"next": 20.0, "past": 8.0}

    cand["wet"] = [93.0 if f == "next" else None for f in cand["fixture_id"]]
    assert write_wet_scores(db_conn, cand) == 2
    got = dict(((f, s), w) for f, s, w in rows(db_conn, "SELECT fixture_id, source, wet_expected_score FROM fantasy_estimates"))
    assert got[("past", "live")] == 50.0           # started: locked, never touched
    assert got[("next", "live")] == 93.0
    assert got[("past", "backtest")] is None


def test_fixture_rain_with_and_without_forecasts(db_conn):
    from db.weather import read_fixture_rain

    load_fixtures(db_conn, [fixture_game(f, datetime(2026, 4, d, 9, 0, tzinfo=timezone.utc))
                            for f, d in (("seen", 1), ("coming", 8), ("unknown", 15))])
    with db_conn, db_conn.cursor() as cur:
        cur.execute("""INSERT INTO fixture_weather (fixture_id, kind, rain_mm) VALUES
                       ('seen', 'observed', 12.5), ('coming', 'forecast', 6), ('unknown', 'forecast', NULL)""")
    assert read_fixture_rain(db_conn) == {"seen": 12.5, "coming": 6.0}
    assert read_fixture_rain(db_conn, observed_only=True) == {"seen": 12.5}
