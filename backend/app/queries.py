"""SQL for the API. Every function takes an open connection and only reads."""

# One row per predicted game for a source, with its result once played.
_GAMES = """
    SELECT f.id, f.season, f.round_number, f.round_name, f.start_time, f.time_confirmed, v.name,
           ht.name, at.name, tt.name, p.home_win_prob, p.pred_home_margin, p.locked_at IS NOT NULL,
           p.home_elo, p.away_elo, p.home_vai, p.away_vai,
           m.home_goals * 6 + m.home_behinds, m.away_goals * 6 + m.away_behinds
    FROM predictions p
    JOIN fixtures f ON f.id = p.fixture_id
    JOIN teams ht ON ht.id = f.home_team_id
    JOIN teams at ON at.id = f.away_team_id
    JOIN teams tt ON tt.id = p.tip_team_id
    LEFT JOIN venues v ON v.id = f.venue_id
    LEFT JOIN matches m ON m.id = f.match_id
    WHERE p.source = %s
"""
GAME_FIELDS = (
    "fixture_id", "season", "round_number", "round_name", "start_time", "time_confirmed", "venue", "home_team",
    "away_team", "tip", "home_win_prob", "pred_home_margin", "locked", "home_elo", "away_elo",
    "home_vai", "away_vai", "home_score", "away_score",
)


def _all(conn, sql: str, params: tuple = ()) -> list[tuple]:
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return cur.fetchall()


def seasons(conn) -> list[tuple[int, list[str]]]:
    """(season, sources) for every season with predictions, newest first."""
    return _all(conn, """
        SELECT f.season, array_agg(DISTINCT p.source ORDER BY p.source)
        FROM predictions p JOIN fixtures f ON f.id = p.fixture_id
        GROUP BY f.season ORDER BY f.season DESC
    """)


def latest_season(conn, source: str) -> int | None:
    rows = _all(conn, "SELECT max(f.season) FROM predictions p JOIN fixtures f ON f.id = p.fixture_id "
                      "WHERE p.source = %s", (source,))
    return rows[0][0]


def current_round(conn, source: str, season: int | None) -> tuple[int, int] | None:
    """(season, round_number): the earliest round with an unplayed game, else the latest round."""
    rows = _all(conn, """
        SELECT f.season, f.round_number, bool_or(f.match_id IS NULL) AS unplayed
        FROM predictions p JOIN fixtures f ON f.id = p.fixture_id
        WHERE p.source = %s AND (%s::int IS NULL OR f.season = %s::int)
        GROUP BY f.season, f.round_number
        ORDER BY f.season, f.round_number
    """, (source, season, season))
    if not rows:
        return None
    unplayed = [(s, r) for s, r, u in rows if u]
    return unplayed[0] if unplayed else (rows[-1][0], rows[-1][1])


def rounds(conn, source: str, season: int) -> list[tuple[int, str]]:
    """(round_number, round_name) for each round of a season with predictions from a source, in order."""
    return _all(conn, """
        SELECT f.round_number, min(f.round_name)
        FROM predictions p JOIN fixtures f ON f.id = p.fixture_id
        WHERE p.source = %s AND f.season = %s
        GROUP BY f.round_number
        ORDER BY f.round_number
    """, (source, season))


def round_games(conn, source: str, season: int, round_number: int) -> list[dict]:
    rows = _all(conn, _GAMES + " AND f.season = %s AND f.round_number = %s ORDER BY f.start_time, f.id",
                (source, season, round_number))
    return [dict(zip(GAME_FIELDS, r)) for r in rows]


def scored_games(conn, source: str, season: int) -> list[dict]:
    """Locked, played games only: what season accuracy counts."""
    rows = _all(conn, _GAMES + " AND f.season = %s AND p.locked_at IS NOT NULL AND m.id IS NOT NULL "
                               "ORDER BY f.round_number, f.start_time", (source, season))
    return [dict(zip(GAME_FIELDS, r)) for r in rows]


def ratings(conn) -> list[tuple]:
    """(team, rating, as_of, config_name), highest rating first."""
    return _all(conn, """
        SELECT t.name, e.rating, e.as_of, e.config_name
        FROM elo_current e JOIN teams t ON t.id = e.team_id
        ORDER BY e.rating DESC, t.name
    """)


def ladder_seasons(conn) -> list[int]:
    """Seasons with results or fixtures, newest first."""
    return [s for (s,) in _all(conn, "SELECT season FROM matches UNION SELECT season FROM fixtures ORDER BY 1 DESC")]


def ladder_rows(conn, season: int) -> list[tuple]:
    """(team, played, wins, losses, draws, points_for, points_against) for every club with a home-and-away result or
    fixture in the season. Unordered: main.py applies the ladder order."""
    return _all(conn, """
        WITH clubs AS (
            SELECT home_team_id AS team_id FROM matches WHERE season = %(s)s AND NOT is_final
            UNION SELECT away_team_id FROM matches WHERE season = %(s)s AND NOT is_final
            UNION SELECT home_team_id FROM fixtures WHERE season = %(s)s AND NOT is_final
            UNION SELECT away_team_id FROM fixtures WHERE season = %(s)s AND NOT is_final
        ), games AS (
            SELECT home_team_id AS team_id, home_goals * 6 + home_behinds AS pf, away_goals * 6 + away_behinds AS pa
            FROM matches WHERE season = %(s)s AND NOT is_final
            UNION ALL
            SELECT away_team_id, away_goals * 6 + away_behinds, home_goals * 6 + home_behinds
            FROM matches WHERE season = %(s)s AND NOT is_final
        )
        SELECT t.name, count(g.team_id), coalesce(sum((g.pf > g.pa)::int), 0), coalesce(sum((g.pf < g.pa)::int), 0),
               coalesce(sum((g.pf = g.pa)::int), 0), coalesce(sum(g.pf), 0), coalesce(sum(g.pa), 0)
        FROM clubs c JOIN teams t ON t.id = c.team_id LEFT JOIN games g ON g.team_id = c.team_id
        GROUP BY t.name
    """, {"s": season})


def ladder_meta(conn, season: int) -> tuple:
    """(date of the last home-and-away result or None, its fixture round name or None, unplayed H&A fixtures)."""
    as_of = _all(conn, "SELECT max(date) FROM matches WHERE season = %s AND NOT is_final", (season,))[0][0]
    latest = _all(conn, """
        SELECT f.round_name FROM fixtures f JOIN matches m ON m.id = f.match_id
        WHERE f.season = %s AND NOT f.is_final ORDER BY m.date DESC, f.start_time DESC LIMIT 1
    """, (season,))
    unplayed = _all(conn, "SELECT count(*) FROM fixtures WHERE season = %s AND NOT is_final AND match_id IS NULL",
                    (season,))[0][0]
    return as_of, latest[0][0] if latest else None, unplayed


def ladder_projection_rows(conn, season: int) -> list[tuple]:
    """(team, simulations, generated_at, expected_wins, expected_points, expected_percentage, p_finals, p_top4,
    p_first, positions) for a projected season."""
    return _all(conn, """
        SELECT t.name, p.simulations, p.generated_at, p.expected_wins, p.expected_points, p.expected_percentage,
               p.p_finals, p.p_top4, p.p_first, p.positions
        FROM ladder_projections p JOIN teams t ON t.id = p.team_id
        WHERE p.season = %s
    """, (season,))
