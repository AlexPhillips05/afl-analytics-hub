"""Draft entries and other competitions' stats in the database."""
import numpy as np
import pandas as pd

from db.new_players import (read_listed_positions, read_other_form, read_player_drafts, read_raw_drafts,
                            read_squad_names, replace_player_drafts)


def _drafts(*rows):
    return pd.DataFrame(rows, columns=["player_id", "year", "kind", "pick"])


def _game(cur, competition, game, player, kicks, tog=80.0, hitouts=0):
    cur.execute("""INSERT INTO raw_other_competition_stats (competition, season, provider_id, player_id, time_on_ground,
                       kicks, handballs, marks, tackles, frees_for, frees_against, hitouts, goals, behinds)
                   VALUES (%s, 2026, %s, %s, %s, %s, 0, 0, 0, 0, 0, %s, 0, 0)""",
                (competition, game, player, tog, kicks, hitouts))


def test_draft_entries_are_replaced_and_a_missing_pick_stays_missing(db_conn):
    with db_conn, db_conn.cursor() as cur:
        cur.execute("INSERT INTO players (id, given_name, surname) VALUES ('p1', 'A', 'One'), ('p2', 'B', 'Two')")
    assert replace_player_drafts(db_conn, _drafts(("p1", 2025, "national", 3), ("p2", 2024, "rookie", np.nan))) == 2
    assert replace_player_drafts(db_conn, _drafts(("p2", 2024, "other", np.nan), ("p1", 2025, "national", 4))) == 2
    out = read_player_drafts(db_conn)
    assert out["player_id"].tolist() == ["p1", "p2"] and out["pick"].iloc[0] == 4 and pd.isna(out["pick"].iloc[1])


def test_raw_drafts_squad_names_and_positions(db_conn):
    with db_conn, db_conn.cursor() as cur:
        cur.execute("""INSERT INTO raw_draft_picks (year, section, pick, player_name, club)
                       VALUES (2025, '2025 national draft', 1, 'A One', 'Essendon')""")
        cur.execute("""INSERT INTO raw_afl_squads (season, provider_id, given_name, surname, team, afl_position)
                       VALUES (2026, 'p1', 'A', 'One', 'Essendon', 'RUCK'), (2026, 'p2', 'B', 'Two', 'Essendon', NULL)""")
    assert read_raw_drafts(db_conn).iloc[0].tolist() == [2025, "2025 national draft", 1, "A One", "Essendon"]
    assert read_squad_names(db_conn)["player_id"].tolist() == ["p1", "p2"]
    assert read_listed_positions(db_conn)["afl_position"].isna().tolist() == [False, True]


def test_form_is_averaged_and_practice_matches_are_kept_apart(db_conn):
    with db_conn, db_conn.cursor() as cur:
        _game(cur, "VFL", "g1", "p1", 10)
        _game(cur, "VFL", "g2", "p1", 20)
        _game(cur, "VFL", "g3", "p1", 99, hitouts=None)      # a scoring stat missing: left out
        _game(cur, "AFLP", "g4", "p1", 10, tog=60.0)
        _game(cur, "AFLP", "g5", "p1", 0, tog=0.0)           # named, never took the field: not a score of 0
        _game(cur, "AFLP", "g5", "p2", 0, tog=0.0)           # his only practice row
    form, practice = read_other_form(db_conn)
    assert form.iloc[0].tolist() == ["VFL", 2026, "p1", 2, 45.0]         # a kick is 3 points
    assert practice.values.tolist() == [[2026, "p1", 30.0, 60.0]]


def test_a_wafl_site_row_is_counted_as_the_listed_players(db_conn):
    with db_conn, db_conn.cursor() as cur:
        cur.execute("""INSERT INTO raw_afl_squads (season, provider_id, given_name, surname, team)
                       VALUES (2026, 'p1', 'Sam', 'Day', 'West Coast')""")
        _game(cur, "WAFL", "WAFL-m1", "WAFL-a", 10, tog=None)
        _game(cur, "WAFL", "WAFL-m1", "WAFL-b", 20, tog=None)
        cur.execute("UPDATE raw_other_competition_stats SET player_name = 'Sam Day', club = 'West Coast' "
                    "WHERE player_id = 'WAFL-a'")
        cur.execute("UPDATE raw_other_competition_stats SET player_name = 'Al Other', club = 'Perth' "
                    "WHERE player_id = 'WAFL-b'")
    form, _ = read_other_form(db_conn)
    assert sorted(form[["player_id", "average"]].values.tolist()) == [["WAFL-b", 60.0], ["p1", 30.0]]


def test_nothing_loaded_gives_empty_frames(db_conn):
    form, practice = read_other_form(db_conn)
    assert form.empty and practice.empty and read_player_drafts(db_conn).empty
