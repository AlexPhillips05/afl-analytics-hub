from datetime import date, datetime, timezone

import pytest
from psycopg2.extras import execute_values

import load_player_matches
from brownlow.load import PLAYER_STATS
from db.matches import replace_matches
from db.player_matches import read_player_matches
from db.reference import sync_reference_data
from tests.db.helpers import played_match, rows

DAY = date(2025, 3, 13)
SQUADS = {  # AFL API names; played_match() is Sydney v Geelong
    "Sydney Swans": [("s1", "Isaac", "Heeney"), ("s2", "Errol", "Gulden"), ("s3", "Tom", "McCartin")],
    "Geelong Cats": [("g1", "Patrick", "Dangerfield"), ("g2", "Tom", "Stewart"), ("g3", "Max", "Holmes")],
}
TABLES_TEAM = {"Sydney Swans": "Sydney", "Geelong Cats": "Geelong"}


def _insert(conn, table: str, records: list[dict]) -> None:
    columns = list(records[0])
    with conn, conn.cursor() as cur:
        execute_values(cur, f"INSERT INTO {table} ({', '.join(columns)}) VALUES %s",
                       [tuple(r[c] for c in columns) for r in records])


def _load_raw(conn, votes: dict[str, int], api_overrides: dict[str, dict] | None = None) -> None:
    """One played match with AFL API stats, AFL Tables rows (Brownlow votes by surname) and coaches votes."""
    team_ids, venue_ids = sync_reference_data(conn)
    replace_matches(conn, [played_match(1, DAY)], team_ids, venue_ids)
    api, tables = [], []
    for team, squad in SQUADS.items():
        for pid, given, surname in squad:
            api.append(dict(provider_id="CD_M1", season=2025, round_number=1, round_name="Round 1",
                            utc_start_time=datetime(2025, 3, 13, 8, 30, tzinfo=timezone.utc),
                            home_team="Sydney Swans", away_team="Geelong Cats", team=team, player_id=pid,
                            given_name=given, surname=surname, position="C", captain=False, time_on_ground=80,
                            **{**{s: 1 for s in PLAYER_STATS}, **(api_overrides or {}).get(pid, {})}))
            tables.append(dict(season=2025, round="1", date=DAY, venue="S.C.G.", home_team="Sydney",
                               away_team="Geelong", playing_for=TABLES_TEAM[team], first_name=given, surname=surname,
                               brownlow_votes=votes.get(surname, 0)))
    _insert(conn, "raw_afl_player_stats", api)
    _insert(conn, "raw_afltables_player_stats", tables)
    coaches = {"Isaac Heeney (SYD)": 10, "Max Holmes (GEEL)": 8, "Errol Gulden (SYD)": 6, "Tom Stewart (GEEL)": 4,
               "Tom McCartin (SYD)": 2}
    _insert(conn, "raw_coaches_votes", [dict(season=2025, round_index=1, home_team="Sydney Swans",
                                             away_team="Geelong Cats", player_name=n, coaches_votes=float(v))
                                        for n, v in coaches.items()])


GOOD = {"Heeney": 3, "Holmes": 2, "Gulden": 1}


def test_load_links_votes_and_stores_player_matches(db_conn):
    _load_raw(db_conn, GOOD)
    _, warnings, written, _ = load_player_matches.run(db_conn)

    assert written == 6 and warnings == []
    stored = rows(db_conn, "SELECT player_id, coaches_votes, brownlow_votes FROM player_matches ORDER BY player_id")
    assert stored == [("g1", 0, 0), ("g2", 4, 0), ("g3", 8, 2), ("s1", 10, 3), ("s2", 6, 1), ("s3", 2, 0)]
    frame = read_player_matches(db_conn)
    s1 = frame.set_index("player_id").loc["s1"]
    assert s1["team"] == "Sydney" and s1["is_home"] and s1["team_score"] == 80 and s1["opp_score"] == 71


def test_a_game_with_two_three_votes_fails_and_keeps_the_previous_rows(db_conn):
    _load_raw(db_conn, GOOD)
    load_player_matches.run(db_conn)
    with db_conn, db_conn.cursor() as cur:
        cur.execute("UPDATE raw_afltables_player_stats SET brownlow_votes = 3 WHERE surname = 'Holmes'")

    with pytest.raises(ValueError, match=r"\[1, 3, 3\]"):
        load_player_matches.run(db_conn)
    assert rows(db_conn, "SELECT COUNT(*) FROM player_matches") == [(6,)]


def test_rebuilding_matches_clears_player_matches_but_keeps_players(db_conn):
    _load_raw(db_conn, GOOD)
    load_player_matches.run(db_conn)
    team_ids, venue_ids = sync_reference_data(db_conn)
    replace_matches(db_conn, [played_match(1, DAY)], team_ids, venue_ids)

    assert rows(db_conn, "SELECT COUNT(*) FROM player_matches") == [(0,)]
    assert rows(db_conn, "SELECT COUNT(*) FROM players") == [(6,)]


def test_role_stats_reach_player_matches(db_conn):
    """Kick-ins played on and ruck contests are copied from the raw AFL API rows into the right columns, NULLs staying NULL
    (spec 2026-12-24-fantasy-role-data)."""
    overrides = {pid: dict(kick_ins_play_on=2, ruck_contests=7) for squad in SQUADS.values() for pid, _, _ in squad}
    overrides["s3"] = dict(kick_ins_play_on=None, ruck_contests=None)
    _load_raw(db_conn, GOOD, overrides)
    load_player_matches.run(db_conn)
    assert rows(db_conn, "SELECT player_id, kick_ins_play_on, ruck_contests FROM player_matches ORDER BY player_id") == [
        ("g1", 2, 7), ("g2", 2, 7), ("g3", 2, 7), ("s1", 2, 7), ("s2", 2, 7), ("s3", None, None)]
