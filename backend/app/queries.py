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


RATINGS_RUN = "tuned"   # run_elo_history.py's TUNED_CONFIG run: the ratings the tips use

# Each side of every rated game of the served run: one row per club per game (alias s), with the match as m.
_SIDES = """
    FROM elo_ratings r
    JOIN elo_runs e ON e.id = r.run_id AND e.name = %(run)s
    JOIN matches m ON m.id = r.match_id
    CROSS JOIN LATERAL (VALUES
        (m.home_team_id, m.away_team_id, m.home_goals * 6 + m.home_behinds, m.away_goals * 6 + m.away_behinds,
         r.home_rating_pre, r.home_rating_post),
        (m.away_team_id, m.home_team_id, m.away_goals * 6 + m.away_behinds, m.home_goals * 6 + m.home_behinds,
         r.away_rating_pre, r.away_rating_post)
    ) AS s (team_id, opponent_id, score_for, score_against, rating_pre, rating_post)
"""


def rating_seasons(conn) -> list[int]:
    """Seasons with rating history, newest first."""
    return [s for (s,) in _all(conn, """
        SELECT DISTINCT m.season FROM elo_ratings r
        JOIN elo_runs e ON e.id = r.run_id AND e.name = %(run)s
        JOIN matches m ON m.id = r.match_id
        ORDER BY 1 DESC
    """, {"run": RATINGS_RUN})]


def rating_rows(conn, season: int) -> list[tuple]:
    """(team, opponent, venue, round_number, round_code, is_final, date, score_for, score_against, rating_pre,
    rating_post): one row per club per rated game of the season, in date order (app/ratings.py RatingRow)."""
    return _all(conn, f"""
        SELECT t.name, o.name, v.name, m.round_number, m.round_code, m.is_final, m.date, s.score_for,
               s.score_against, s.rating_pre, s.rating_post
        {_SIDES}
        JOIN teams t ON t.id = s.team_id
        JOIN teams o ON o.id = s.opponent_id
        JOIN venues v ON v.id = m.venue_id
        WHERE m.season = %(s)s
        ORDER BY m.date, m.afltables_game, t.name
    """, {"run": RATINGS_RUN, "s": season})


def points_per_elo(conn) -> float | None:
    """Points of predicted margin per Elo point (rating_scale), or None before predict_round.py has stored it."""
    rows = _all(conn, "SELECT points_per_elo FROM rating_scale WHERE id = 1")
    return rows[0][0] if rows else None


def ladder_ratings(conn, season: int) -> dict[str, float]:
    """Each club's rating for the ladder: the stored next-game rating when `season` is the latest fixtured season
    (elo_season_ratings), otherwise its last rating of that season (finals included)."""
    stored = _all(conn, """
        SELECT t.name, s.rating FROM elo_season_ratings s JOIN teams t ON t.id = s.team_id WHERE s.season = %s
    """, (season,))
    if stored:
        return dict(stored)
    return dict(_all(conn, f"""
        SELECT DISTINCT ON (s.team_id) t.name, s.rating_post
        {_SIDES}
        JOIN teams t ON t.id = s.team_id
        WHERE m.season = %(s)s
        ORDER BY s.team_id, m.date DESC, m.afltables_game DESC
    """, {"run": RATINGS_RUN, "s": season}))


def brownlow_seasons(conn) -> list[tuple[int, str, list[int]]]:
    """(season, source, rounds) per season with projections: live where the season has live rows, else backtest."""
    rows = _all(conn, """
        SELECT season, source, array_agg(DISTINCT round ORDER BY round)
        FROM brownlow_projections GROUP BY season, source ORDER BY season DESC, source DESC
    """)
    chosen: dict[int, tuple[int, str, list[int]]] = {}
    for season, source, rounds in rows:          # 'live' sorts before 'backtest' (DESC)
        chosen.setdefault(season, (season, source, list(rounds)))
    return list(chosen.values())


def brownlow_board(conn, season: int, source: str, round_: int) -> list[tuple]:
    """(player_id, name, team, votes_so_far, expected_total, low, high, p_win, p_top3, ineligible, simulations,
    generated_at, actual_votes) for one stored round, by expected total. actual_votes is null until counted."""
    return _all(conn, """
        WITH counted AS (
            SELECT pm.player_id, sum(pm.brownlow_votes)::int AS votes
            FROM player_matches pm JOIN matches m ON m.id = pm.match_id
            WHERE m.season = %(s)s AND NOT m.is_final AND pm.brownlow_votes IS NOT NULL
            GROUP BY pm.player_id
        ), done AS (SELECT EXISTS (SELECT 1 FROM counted) AS yes)
        SELECT b.player_id, p.given_name || ' ' || p.surname, t.name, b.votes_so_far, b.expected_total, b.low,
               b.high, b.p_win, b.p_top3, b.ineligible, b.simulations, b.generated_at,
               CASE WHEN done.yes THEN coalesce(c.votes, 0) END
        FROM brownlow_projections b
        JOIN players p ON p.id = b.player_id
        JOIN teams t ON t.id = b.team_id
        CROSS JOIN done
        LEFT JOIN counted c ON c.player_id = b.player_id
        WHERE b.season = %(s)s AND b.source = %(src)s AND b.round = %(r)s
        ORDER BY b.expected_total DESC, p.surname
    """, {"s": season, "src": source, "r": round_})


def brownlow_history(conn, season: int, source: str) -> list[tuple]:
    """(player_id, name, team, round, expected_total, p_win) for players ever in a round's top 10 by expected
    total, ordered by player then round."""
    return _all(conn, """
        WITH ranked AS (
            SELECT player_id, rank() OVER (PARTITION BY round ORDER BY expected_total DESC) AS place
            FROM brownlow_projections WHERE season = %(s)s AND source = %(src)s
        ), top AS (SELECT DISTINCT player_id FROM ranked WHERE place <= 10)
        SELECT b.player_id, p.given_name || ' ' || p.surname, t.name, b.round, b.expected_total, b.p_win
        FROM brownlow_projections b
        JOIN top USING (player_id)
        JOIN players p ON p.id = b.player_id
        JOIN teams t ON t.id = b.team_id
        WHERE b.season = %(s)s AND b.source = %(src)s
        ORDER BY p.surname, b.player_id, b.round
    """, {"s": season, "src": source})
