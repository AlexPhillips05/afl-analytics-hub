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
