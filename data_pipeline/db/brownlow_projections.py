"""brownlow_projections (per-round history of the projected count) and the reads the projection needs."""
import math
from datetime import datetime

import pandas as pd
from psycopg2.extras import execute_values

BACKTEST = "backtest"
LIVE = "live"
TABLE_COLUMNS = ["player_id", "team", "votes_so_far", "expected_total", "low", "high", "p_win", "p_top3",
                 "ineligible"]
STORED_COLUMNS = ("season", "round", "source", "player_id", "team_id", "votes_so_far", "expected_total", "low",
                  "high", "p_win", "p_top3", "ineligible", "simulations", "generated_at", "model_version")


def _rows(season: int, round_: int, source: str, table: pd.DataFrame, team_ids: dict[str, int], simulations: int,
          generated_at: datetime, model_version: str) -> list[tuple]:
    out = []
    for r in table[TABLE_COLUMNS].itertuples(index=False):
        p_win = None if r.p_win is None or math.isnan(r.p_win) else float(r.p_win)
        out.append((season, round_, source, r.player_id, team_ids[r.team], float(r.votes_so_far),
                    float(r.expected_total), float(r.low), float(r.high), p_win, float(r.p_top3),
                    bool(r.ineligible), simulations, generated_at, model_version))
    return out


def _insert(cur, rows: list[tuple]) -> None:
    if rows:
        execute_values(cur, f"INSERT INTO brownlow_projections ({', '.join(STORED_COLUMNS)}) VALUES %s", rows)


def replace_round(conn, season: int, round_: int, source: str, table: pd.DataFrame, team_ids: dict[str, int],
                  simulations: int, generated_at: datetime, model_version: str) -> int:
    """Replace one (season, round, source) slice in one transaction; other rounds stay. Returns rows written."""
    rows = _rows(season, round_, source, table, team_ids, simulations, generated_at, model_version)
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM brownlow_projections WHERE season = %s AND round = %s AND source = %s",
                    (season, round_, source))
        _insert(cur, rows)
    return len(rows)


def replace_backtest(conn, tables: list[tuple[int, int, pd.DataFrame]], team_ids: dict[str, int], simulations: int,
                     generated_at: datetime, model_version: str) -> int:
    """Replace every backtest row with `tables` ((season, round, table) each); live rows untouched."""
    rows = [row for season, round_, table in tables
            for row in _rows(season, round_, BACKTEST, table, team_ids, simulations, generated_at, model_version)]
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM brownlow_projections WHERE source = %s", (BACKTEST,))
        _insert(cur, rows)
    return len(rows)


_APPEARANCES = ["match_id", "date", "round_number", "team", "player_id", "season", "given_name", "surname"]


def _all(conn, sql: str, params: tuple = ()) -> list[tuple]:
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return cur.fetchall()


def read_appearances(conn, first: int, last: int) -> pd.DataFrame:
    """Every player in every home-and-away game of seasons first..last (official round numbers)."""
    return pd.DataFrame(_all(conn, """
        SELECT pm.match_id, m.date, m.round_number, t.name, pm.player_id, m.season, p.given_name, p.surname
        FROM player_matches pm
        JOIN matches m ON m.id = pm.match_id
        JOIN teams t ON t.id = pm.team_id
        JOIN players p ON p.id = pm.player_id
        WHERE NOT m.is_final AND m.season BETWEEN %s AND %s
        ORDER BY m.date, m.id, t.name, pm.player_id
    """, (first, last)), columns=_APPEARANCES)


def read_estimates(conn, season: int, source: str) -> pd.DataFrame:
    """match_id, player_id, p3, p2, p1, expected_votes for a season's estimated games (fixtures linked to a match)."""
    return pd.DataFrame(_all(conn, """
        SELECT f.match_id, e.player_id, e.p3, e.p2, e.p1, e.expected_votes
        FROM brownlow_estimates e JOIN fixtures f ON f.id = e.fixture_id
        WHERE e.source = %s AND f.season = %s AND f.match_id IS NOT NULL
        ORDER BY f.match_id, e.player_id
    """, (source, season)), columns=["match_id", "player_id", "p3", "p2", "p1", "expected_votes"])


def read_unplayed(conn, season: int) -> list[tuple[str, str, str]]:
    """(fixture id, home club, away club) for home-and-away fixtures not yet played: unlinked to a match, or linked
    to one whose AFL API player stats haven't arrived (it has no player_matches rows, so it isn't in
    `read_appearances` either)."""
    return [tuple(r) for r in _all(conn, """
        SELECT f.id, ht.name, at.name FROM fixtures f
        JOIN teams ht ON ht.id = f.home_team_id JOIN teams at ON at.id = f.away_team_id
        WHERE f.season = %s AND NOT f.is_final
          AND (f.match_id IS NULL OR NOT EXISTS (SELECT 1 FROM player_matches pm WHERE pm.match_id = f.match_id))
        ORDER BY f.start_time, f.id
    """, (season,))]


def count_fixtures(conn, season: int) -> int:
    """How many home-and-away fixtures the season has."""
    return _all(conn, "SELECT count(*) FROM fixtures WHERE season = %s AND NOT is_final", (season,))[0][0]


def read_actual_votes(conn, first: int, last: int) -> pd.DataFrame:
    """season, player_id, votes: Brownlow votes per player per counted season."""
    return pd.DataFrame(_all(conn, """
        SELECT m.season, pm.player_id, sum(pm.brownlow_votes)::int
        FROM player_matches pm JOIN matches m ON m.id = pm.match_id
        WHERE NOT m.is_final AND pm.brownlow_votes IS NOT NULL AND m.season BETWEEN %s AND %s
        GROUP BY m.season, pm.player_id
    """, (first, last)), columns=["season", "player_id", "votes"])


def read_backtest_win_probs(conn, first: int, last: int) -> dict[str, dict[str, float]]:
    """match id -> {club: backtest win probability} for played home-and-away games."""
    out = {}
    for match_id, home, away, p in _all(conn, """
        SELECT f.match_id, ht.name, at.name, p.home_win_prob FROM predictions p
        JOIN fixtures f ON f.id = p.fixture_id
        JOIN teams ht ON ht.id = f.home_team_id JOIN teams at ON at.id = f.away_team_id
        WHERE p.source = %s AND f.match_id IS NOT NULL AND NOT f.is_final AND f.season BETWEEN %s AND %s
    """, (BACKTEST, first, last)):
        out[match_id] = {home: p, away: 1.0 - p}
    return out


def latest_live_season(conn) -> int | None:
    """The latest season with live Brownlow estimates."""
    return _all(conn, """
        SELECT max(f.season) FROM brownlow_estimates e JOIN fixtures f ON f.id = e.fixture_id WHERE e.source = %s
    """, (LIVE,))[0][0]


def season_counted(conn, season: int) -> bool:
    """True once the season's Brownlow votes are known."""
    return _all(conn, """
        SELECT EXISTS (SELECT 1 FROM player_matches pm JOIN matches m ON m.id = pm.match_id
                       WHERE m.season = %s AND pm.brownlow_votes IS NOT NULL)
    """, (season,))[0][0]


def read_model_version(conn, season: int, source: str) -> str:
    """The newest vote-model version among a season's estimates."""
    (version,) = _all(conn, """
        SELECT max(e.model_version) FROM brownlow_estimates e JOIN fixtures f ON f.id = e.fixture_id
        WHERE e.source = %s AND f.season = %s
    """, (source, season))[0]
    if version is None:
        raise ValueError(f"No {source} Brownlow estimates for {season}")
    return version


def read_player_names(conn) -> dict[str, str]:
    return {pid: f"{given} {surname}" for pid, given, surname in
            _all(conn, "SELECT id, given_name, surname FROM players")}
