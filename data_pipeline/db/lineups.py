"""Reads for lineup-aware tipping: each player's chance of playing per future fixture, and player names."""
import pandas as pd

ROUND_CHANCE_COLUMNS = ("fixture_id", "team", "player_id", "chance")


def read_round_chances(conn) -> pd.DataFrame:
    """fantasy_round_projections rows with a fixture (byes have none), AFL Tables team names."""
    with conn.cursor() as cur:
        cur.execute("""
            SELECT r.fixture_id, t.name, r.player_id, r.chance_of_playing
            FROM fantasy_round_projections r JOIN teams t ON t.id = r.team_id
            WHERE r.fixture_id IS NOT NULL
            ORDER BY r.fixture_id, t.name, r.player_id
        """)
        return pd.DataFrame(cur.fetchall(), columns=list(ROUND_CHANCE_COLUMNS))


def read_player_names(conn) -> dict[str, str]:
    with conn.cursor() as cur:
        cur.execute("SELECT id, given_name || ' ' || surname FROM players")
        return dict(cur.fetchall())


def read_fixture_rounds(conn, fixture_ids) -> dict[str, tuple[int, int]]:
    """fixture_id -> (season, round_number) for the given fixtures."""
    ids = list(fixture_ids)
    if not ids:
        return {}
    with conn.cursor() as cur:
        cur.execute("SELECT id, season, round_number FROM fixtures WHERE id = ANY(%s)", (ids,))
        return {fid: (season, rnd) for fid, season, rnd in cur.fetchall()}


def read_club_lists(conn) -> dict[tuple[int, str], set[str]]:
    """(season, AFL Tables team name) -> the player ids on that club's list."""
    with conn.cursor() as cur:
        cur.execute("SELECT c.season, t.name, c.player_id FROM club_lists c JOIN teams t ON t.id = c.team_id")
        lists: dict[tuple[int, str], set[str]] = {}
        for season, team, pid in cur.fetchall():
            lists.setdefault((season, team), set()).add(pid)
        return lists


def read_round_labels(conn) -> dict[str, str]:
    """match_id -> official round label ("R12", "OR" for the Opening Round, "QF" for finals).

    Not matches.round_code: AFL Tables codes the Opening Round "R1" from 2024, shifting every later round by one."""
    with conn.cursor() as cur:
        cur.execute("""SELECT id, CASE WHEN is_final THEN round_code WHEN round_number = 0 THEN 'OR'
                                       ELSE 'R' || round_number END FROM matches""")
        return dict(cur.fetchall())
