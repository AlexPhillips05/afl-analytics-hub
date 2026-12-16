from datetime import date, datetime, timezone

import pandas as pd

from db.fantasy_lists import (fetch_times, insert_positions, last_on_field_positions, latest_positions, positions_before, read_benchmark_averages, read_club_lists,
                              read_dates_of_birth, read_latest_position_map, read_position_lists, replace_benchmarks,
                              replace_club_lists, replace_season_positions, season_start_date, seasons_without_positions,
                              upsert_player_details)
from db.reference import sync_reference_data
from tests.db.helpers import rows


def _lists():
    return pd.DataFrame({"season": [2026, 2027, 2027], "team": ["Sydney", "Geelong", "Sydney"],
                         "player_id": ["a", "a", "b"], "given_name": ["Al", "Al", "Bo"], "surname": ["X", "X", "Y"],
                         "date_of_birth": [date(2000, 1, 1)] * 2 + [date(2008, 5, 5)], "draft_year": [2018, 2018, 2026],
                         "debut_year": [2019, 2019, None], "afl_position": ["MIDFIELDER"] * 3})


def test_lists_and_player_details(db_conn):
    team_ids, _ = sync_reference_data(db_conn)
    lists = _lists()
    upsert_player_details(db_conn, lists)
    for season in (2026, 2027):
        replace_club_lists(db_conn, season, lists[lists["season"] == season], team_ids)
    stored = read_club_lists(db_conn)
    assert stored.sort_values(["season", "player_id"])[["season", "team", "player_id"]].values.tolist() == [
        [2026, "Sydney", "a"], [2027, "Geelong", "a"], [2027, "Sydney", "b"]]           # traded: a moved club
    assert read_dates_of_birth(db_conn)["b"] == date(2008, 5, 5)
    replace_club_lists(db_conn, 2027, lists[lists["player_id"] == "b"], team_ids)       # a delisted from 2027
    assert read_club_lists(db_conn).query("season == 2027")["player_id"].tolist() == ["b"]


def test_position_history_and_benchmarks(db_conn):
    sync_reference_data(db_conn)
    upsert_player_details(db_conn, _lists())
    insert_positions(db_conn, 2027, 0, pd.DataFrame({"player_id": ["a", "b"], "positions": [["MID"], ["RUC"]],
                                                     "fallback": [False, True]}))
    insert_positions(db_conn, 2027, 6, pd.DataFrame({"player_id": ["a"], "positions": [["MID", "FWD"]],
                                                     "fallback": [False]}))
    assert latest_positions(db_conn, 2027) == {"a": (["MID", "FWD"], False), "b": (["RUC"], True)}
    assert read_latest_position_map(db_conn, 2027) == {"a": ["MID", "FWD"], "b": ["RUC"]}
    assert rows(db_conn, "SELECT count(*) FROM fantasy_positions")[0][0] == 3
    bench = pd.DataFrame({"player_id": ["a", "b"], "proj_avg": [100.0, 55.0], "status": ["playing", "injured"],
                          "cost": [900000, 200000], "adp": [2.0, 150.0], "owned_by": [90.0, 1.0]})
    replace_benchmarks(db_conn, 2027, 1, bench)
    replace_benchmarks(db_conn, 2027, 1, bench.iloc[[1]])
    assert read_benchmark_averages(db_conn, 2027) == {"b": 55.0}
    assert rows(db_conn, "SELECT count(*) FROM fantasy_benchmarks")[0][0] == 1


def test_last_on_field_positions_date_cut(db_conn):
    sync_reference_data(db_conn)
    with db_conn, db_conn.cursor() as cur:
        cur.execute("SELECT id FROM teams LIMIT 2")
        home, away = [r[0] for r in cur.fetchall()]
        cur.execute("SELECT id FROM venues LIMIT 1")
        venue = cur.fetchone()[0]
    upsert_player_details(db_conn, _lists())
    with db_conn, db_conn.cursor() as cur:
        for i, (season, day) in enumerate(((2026, date(2026, 5, 1)), (2027, date(2027, 4, 1)))):
            match_id = f"afltables-{i}"
            cur.execute("""INSERT INTO matches (id, afltables_game, season, round_number, round_code, is_final, date,
                           venue_id, home_team_id, away_team_id, home_goals, home_behinds, away_goals, away_behinds)
                           VALUES (%s, %s, %s, 1, 'R1', false, %s, %s, %s, %s, 10, 5, 8, 5)""",
                        (match_id, i, season, day, venue, home, away))
            pos = "FB" if season == 2026 else "C"
            cur.execute("INSERT INTO player_matches (match_id, player_id, team_id, position) VALUES (%s, 'a', %s, %s)",
                        (match_id, home, pos))
    assert last_on_field_positions(db_conn) == {"a": "C"}
    assert last_on_field_positions(db_conn, date(2027, 1, 1)) == {"a": "FB"}
    assert season_start_date(db_conn, 2027) == date(2027, 4, 1)


def test_seasons_without_positions(db_conn):
    team_ids, _ = sync_reference_data(db_conn)
    lists = _lists()
    upsert_player_details(db_conn, lists)
    for season in (2026, 2027):
        replace_club_lists(db_conn, season, lists[lists["season"] == season], team_ids)
    assert seasons_without_positions(db_conn, 2027) == [2026]
    insert_positions(db_conn, 2026, 0, pd.DataFrame({"player_id": ["a"], "positions": [["MID"]], "fallback": [True]}))
    assert seasons_without_positions(db_conn, 2027) == []
    assert seasons_without_positions(db_conn, None) == [2027]


def test_upsert_player_details_keeps_known_values(db_conn):
    sync_reference_data(db_conn)
    upsert_player_details(db_conn, _lists())
    blank = _lists().assign(date_of_birth=None, draft_year=None, debut_year=None)
    upsert_player_details(db_conn, blank)
    assert read_dates_of_birth(db_conn)["a"] == date(2000, 1, 1)


def test_fetch_times(db_conn):
    assert fetch_times(db_conn, 2027) == (None, None)


def test_position_lists_and_season_replace(db_conn):
    sync_reference_data(db_conn)
    upsert_player_details(db_conn, _lists())
    with db_conn, db_conn.cursor() as cur:
        cur.execute("""INSERT INTO raw_fantasy_position_lists (season, player_name, club, positions, source_url)
                       VALUES (2027, 'Al X', 'GEEL', 'MID/FWD', 'u'), (2026, 'Bo Y', 'SYD', 'RUCK', 'u')""")
        cur.execute("""INSERT INTO raw_fantasy_position_lists (season, after_round, player_name, club, old_positions,
                                                               positions, source_url)
                       VALUES (2026, 5, 'Bo Y', 'Sydney', 'RUCK', 'RUCK/FWD', 'u')""")
    # Pre-season rows (after_round -1, old positions none) before a season's in-season updates.
    assert read_position_lists(db_conn).astype(object).where(lambda d: d.notna(), None).values.tolist() == [[2026, -1, "Bo Y", "SYD", None, "RUCK"],
                                                            [2026, 5, "Bo Y", "Sydney", "RUCK", "RUCK/FWD"],
                                                            [2027, -1, "Al X", "GEEL", None, "MID/FWD"]]
    insert_positions(db_conn, 2027, 1, pd.DataFrame({"player_id": ["a", "b"], "positions": [["MID"], ["RUC"]],
                                                     "fallback": [False, False]}))
    insert_positions(db_conn, 2026, 0, pd.DataFrame({"player_id": ["a"], "positions": [["DEF"]], "fallback": [True]}))
    replace_season_positions(db_conn, 2027, 0, pd.DataFrame({"player_id": ["a"], "positions": [["MID", "FWD"]],
                                                             "fallback": [False]}))
    assert latest_positions(db_conn, 2027) == {"a": (["MID", "FWD"], False)}       # every earlier 2027 row gone
    assert latest_positions(db_conn, 2026) == {"a": (["DEF"], True)}               # other seasons untouched
    # Positions in force for a round: the latest row from a round at or before it.
    insert_positions(db_conn, 2026, 6, pd.DataFrame({"player_id": ["a"], "positions": [["DEF", "MID"]],
                                                     "fallback": [False]}))
    assert positions_before(db_conn, 2026, 5) == {"a": (["DEF"], True)}
    assert positions_before(db_conn, 2026, 6) == {"a": (["DEF", "MID"], False)}
