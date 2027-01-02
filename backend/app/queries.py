"""SQL for the API. Every function takes an open connection and only reads."""
from datetime import date



# One row per predicted game for a source, with its result once played.
_GAMES = """
    SELECT f.id, f.season, f.round_number, f.round_name, f.start_time, f.time_confirmed, v.name,
           ht.name, at.name, tt.name, p.home_win_prob, p.pred_home_margin, p.locked_at IS NOT NULL,
           p.home_elo, p.away_elo, p.home_vai, p.away_vai, p.home_lineup, p.away_lineup, p.lineup_source, p.lineup_notes,
           m.home_goals * 6 + m.home_behinds, m.away_goals * 6 + m.away_behinds,
           mt.home_win_prob, mt.pred_home_margin, w.kind, w.rain_mm, w.wind_kmh, p.pred_total, p.margin_spread, p.rain_points,
           f.is_final
    FROM predictions p
    JOIN fixtures f ON f.id = p.fixture_id
    JOIN teams ht ON ht.id = f.home_team_id
    JOIN teams at ON at.id = f.away_team_id
    JOIN teams tt ON tt.id = p.tip_team_id
    LEFT JOIN venues v ON v.id = f.venue_id
    LEFT JOIN matches m ON m.id = f.match_id
    LEFT JOIN market_tips mt ON mt.fixture_id = f.id AND mt.source = 'punters'   -- display only, never a model input
    LEFT JOIN fixture_weather w ON w.fixture_id = f.id                            -- display only (the wet tag)
    WHERE p.source = %s
"""
GAME_FIELDS = (
    "fixture_id", "season", "round_number", "round_name", "start_time", "time_confirmed", "venue", "home_team",
    "away_team", "tip", "home_win_prob", "pred_home_margin", "locked", "home_elo", "away_elo",
    "home_vai", "away_vai", "home_lineup", "away_lineup", "lineup_source", "lineup_notes", "home_score", "away_score",
    "market_home_win_prob", "market_pred_home_margin", "weather_kind", "weather_rain_mm", "weather_wind_kmh",
    "pred_total", "margin_spread", "rain_points", "is_final",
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


def ladder_rows(conn, season: int, through: date | None = None, before_round: int | None = None) -> list[tuple]:
    """(team, played, wins, losses, draws, points_for, points_against) for every club with a home-and-away result or
    fixture in the season. Unordered: main.py applies the ladder order. `through` counts only results on or before
    that date (None: every result); `before_round` only results of earlier rounds (None: every round)."""
    return _all(conn, """
        WITH clubs AS (
            SELECT home_team_id AS team_id FROM matches WHERE season = %(s)s AND NOT is_final
            UNION SELECT away_team_id FROM matches WHERE season = %(s)s AND NOT is_final
            UNION SELECT home_team_id FROM fixtures WHERE season = %(s)s AND NOT is_final
            UNION SELECT away_team_id FROM fixtures WHERE season = %(s)s AND NOT is_final
        ), games AS (
            SELECT home_team_id AS team_id, home_goals * 6 + home_behinds AS pf, away_goals * 6 + away_behinds AS pa
            FROM matches WHERE season = %(s)s AND NOT is_final AND (%(t)s::date IS NULL OR date <= %(t)s)
                AND (%(r)s::int IS NULL OR round_number < %(r)s)
            UNION ALL
            SELECT away_team_id, away_goals * 6 + away_behinds, home_goals * 6 + home_behinds
            FROM matches WHERE season = %(s)s AND NOT is_final AND (%(t)s::date IS NULL OR date <= %(t)s)
                AND (%(r)s::int IS NULL OR round_number < %(r)s)
        )
        SELECT t.name, count(g.team_id), coalesce(sum((g.pf > g.pa)::int), 0), coalesce(sum((g.pf < g.pa)::int), 0),
               coalesce(sum((g.pf = g.pa)::int), 0), coalesce(sum(g.pf), 0), coalesce(sum(g.pa), 0)
        FROM clubs c JOIN teams t ON t.id = c.team_id LEFT JOIN games g ON g.team_id = c.team_id
        GROUP BY t.name
    """, {"s": season, "t": through, "r": before_round})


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


def ladder_rounds_played(conn, season: int, through: date | None = None) -> list[int]:
    """Home-and-away round numbers with a result (on or before `through`; None: any), ascending."""
    return [r for (r,) in _all(conn, """
        SELECT DISTINCT round_number FROM matches
        WHERE season = %s AND NOT is_final AND (%s::date IS NULL OR date <= %s) ORDER BY 1
    """, (season, through, through))]


def ladder_final_round(conn, season: int) -> int | None:
    """The season's last home-and-away round number (from played matches), or None before any result."""
    return _all(conn, "SELECT max(round_number) FROM matches WHERE season = %s AND NOT is_final", (season,))[0][0]


def ladder_projection_rounds(conn, season: int) -> tuple[str | None, list[int]]:
    """(source, rounds ascending) of the season's stored projections: live if it has any, else backtest."""
    found = _all(conn, """
        SELECT source, array_agg(DISTINCT after_round ORDER BY after_round) FROM ladder_projections
        WHERE season = %s GROUP BY source
    """, (season,))
    by_source = dict(found)
    for source in ("live", "backtest"):
        if source in by_source:
            return source, list(by_source[source])
    return None, []


def ladder_projection_rows(conn, season: int, after_round: int, source: str) -> list[tuple]:
    """(team, simulations, generated_at, expected_wins, expected_points, expected_percentage, p_finals, p_top4,
    p_first, positions, as_of) for one stored projection."""
    return _all(conn, """
        SELECT t.name, p.simulations, p.generated_at, p.expected_wins, p.expected_points, p.expected_percentage,
               p.p_finals, p.p_top4, p.p_first, p.positions, p.as_of
        FROM ladder_projections p JOIN teams t ON t.id = p.team_id
        WHERE p.season = %s AND p.after_round = %s AND p.source = %s
    """, (season, after_round, source))


def chances_seasons(conn) -> list[int]:
    """Seasons with stored finals chances, newest first."""
    return [s for (s,) in _all(conn, "SELECT DISTINCT season FROM finals_projections ORDER BY 1 DESC")]


def chances_rows(conn, season: int) -> list[tuple]:
    """(source, after_round, team, p_finals, p_top4, p_last8, p_last6, p_prelim, p_grand_final, p_premier, simulations,
    generated_at) in round order: the live rows if the season has any, else the backtest's."""
    return _all(conn, """
        SELECT p.source, p.after_round, t.name, p.p_finals, p.p_top4, p.p_last8, p.p_last6, p.p_prelim, p.p_grand_final,
               p.p_premier, p.simulations, p.generated_at
        FROM finals_projections p JOIN teams t ON t.id = p.team_id
        WHERE p.season = %(s)s
          AND p.source = (SELECT max(source) FROM finals_projections WHERE season = %(s)s)   -- 'live' > 'backtest'
        ORDER BY p.after_round, t.name
    """, {"s": season})


def premier_chances(conn, season: int, after_round: int, source: str) -> dict[str, float]:
    """Each club's chance of the flag at one stored ladder projection (empty: none stored)."""
    return dict(_all(conn, """
        SELECT t.name, p.p_premier FROM finals_projections p JOIN teams t ON t.id = p.team_id
        WHERE p.season = %s AND p.after_round = %s AND p.source = %s
    """, (season, after_round, source)))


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


def preseason_ratings(conn) -> tuple[int, list[tuple[str, float]]] | None:
    """(season, [(team, carried-over rating)]) for the latest fixtured season that has stored ratings but no rated
    game yet (elo_season_ratings), highest rating first; None when there isn't one."""
    rows = _all(conn, """
        SELECT s.season, t.name, s.rating FROM elo_season_ratings s JOIN teams t ON t.id = s.team_id
        WHERE s.season = (SELECT max(season) FROM elo_season_ratings)
          AND NOT EXISTS (
            SELECT 1 FROM elo_ratings r JOIN elo_runs e ON e.id = r.run_id AND e.name = %(run)s
            JOIN matches m ON m.id = r.match_id WHERE m.season = s.season)
        ORDER BY s.rating DESC, t.name
    """, {"run": RATINGS_RUN})
    return (rows[0][0], [(t, r) for _, t, r in rows]) if rows else None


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


def ladder_ratings_as_of(conn, season: int, as_of: date | None) -> dict[str, float]:
    """Each club's rating as it stood after the games dated `as_of`: the rating going into its first game of the
    season after that date (None: its first game, the carried-over rating), else its last rating on or before it."""
    cut = as_of or date.min
    return dict(_all(conn, f"""
        SELECT DISTINCT ON (s.team_id) t.name,
               CASE WHEN m.date > %(cut)s THEN s.rating_pre ELSE s.rating_post END
        {_SIDES}
        JOIN teams t ON t.id = s.team_id
        WHERE m.season = %(s)s
        ORDER BY s.team_id, (m.date > %(cut)s) DESC,
                 CASE WHEN m.date > %(cut)s THEN m.date END ASC, m.date DESC, m.afltables_game DESC
    """, {"run": RATINGS_RUN, "s": season, "cut": cut}))


def brownlow_seasons(conn) -> list[tuple[int, str, list[int]]]:
    """(season, source, rounds) per season with projections: live where the season has live rows, else backtest."""
    rows = _all(conn, """
        SELECT season, source, array_agg(DISTINCT round ORDER BY round)
        FROM brownlow_projections GROUP BY season, source ORDER BY season DESC, source DESC
    """)
    chosen: dict[int, tuple[int, str, list[int]]] = {}
    for season, source, rounds in rows:          # 'live' sorts before 'backtest' (DESC)
        chosen.setdefault(season, (season, source, list(rounds)))
    # The latest fixtured season, if it has no projection yet: listed with no rounds (pre-season).
    latest = _all(conn, "SELECT max(season) FROM fixtures")[0][0]
    if latest is not None and latest not in chosen and (not chosen or latest > max(chosen)):
        return [(latest, "live", [])] + list(chosen.values())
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


# The season's home-and-away fixtures with each game's official round: matches.round_number once the fixture links to
# a match, else fixtures.round_number.
_SEASON_GAMES = """
    season_games AS (
        SELECT f.id AS fixture_id, f.match_id, coalesce(m.round_number, f.round_number) AS round, f.start_time,
               f.home_team_id, f.away_team_id, m.home_goals * 6 + m.home_behinds AS home_score,
               m.away_goals * 6 + m.away_behinds AS away_score
        FROM fixtures f LEFT JOIN matches m ON m.id = f.match_id
        WHERE f.season = %(s)s AND NOT f.is_final
    )"""


def brownlow_counted(conn, season: int) -> bool:
    """Whether the season's Brownlow votes are in (any home-and-away game has them)."""
    return _all(conn, """
        SELECT EXISTS (SELECT 1 FROM player_matches pm JOIN matches m ON m.id = pm.match_id
                       WHERE m.season = %s AND NOT m.is_final AND pm.brownlow_votes IS NOT NULL)
    """, (season,))[0][0]


def brownlow_winners(conn, season: int) -> list[str]:
    """Player ids with the season's highest home-and-away Brownlow vote total among players not flagged ineligible on
    any of the season's projection rows (any source); several on a tie. Empty until the votes are in."""
    return [r[0] for r in _all(conn, """
        WITH totals AS (
            SELECT pm.player_id, SUM(pm.brownlow_votes) AS votes
            FROM player_matches pm JOIN matches m ON m.id = pm.match_id
            WHERE m.season = %(s)s AND NOT m.is_final AND pm.brownlow_votes IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM brownlow_projections bp
                              WHERE bp.season = %(s)s AND bp.player_id = pm.player_id AND bp.ineligible)
            GROUP BY pm.player_id
        )
        SELECT player_id FROM totals WHERE votes = (SELECT MAX(votes) FROM totals) ORDER BY player_id
    """, {"s": season})]


def brownlow_club_games(conn, season: int) -> list[tuple[str, int, int]]:
    """(team, round, games): each club's home-and-away games per round of the season."""
    return _all(conn, f"""
        WITH {_SEASON_GAMES}
        SELECT t.name, g.round, count(*)::int
        FROM season_games g JOIN teams t ON t.id IN (g.home_team_id, g.away_team_id)
        GROUP BY t.name, g.round ORDER BY g.round, t.name
    """, {"s": season})


def brownlow_player_games(conn, season: int, source: str, player_ids: list[str]) -> list[tuple]:
    """(player_id, round, fixture_id, expected_votes, brownlow_votes): each listed player's played home-and-away games,
    with the `source` estimate (null until estimated), in start-time order."""
    return _all(conn, f"""
        WITH {_SEASON_GAMES}
        SELECT pm.player_id, g.round, g.fixture_id, e.expected_votes, pm.brownlow_votes
        FROM season_games g
        JOIN player_matches pm ON pm.match_id = g.match_id
        LEFT JOIN brownlow_estimates e ON e.fixture_id = g.fixture_id AND e.player_id = pm.player_id
                                      AND e.source = %(src)s
        WHERE pm.player_id = ANY(%(ids)s)
        ORDER BY pm.player_id, g.start_time
    """, {"s": season, "src": source, "ids": player_ids})


def brownlow_win_trend(conn, season: int, source: str, round_: int, player_ids: list[str]) -> list[tuple]:
    """(player_id, round, p_win) at each stored round up to `round_`, ordered by player then round."""
    return _all(conn, """
        SELECT player_id, round, p_win FROM brownlow_projections
        WHERE season = %(s)s AND source = %(src)s AND round <= %(r)s AND player_id = ANY(%(ids)s)
        ORDER BY player_id, round
    """, {"s": season, "src": source, "r": round_, "ids": player_ids})


def brownlow_estimate_source(conn, season: int) -> str:
    """'live' when the season has live Brownlow estimates, else 'backtest'."""
    live = _all(conn, """
        SELECT EXISTS (SELECT 1 FROM brownlow_estimates e JOIN fixtures f ON f.id = e.fixture_id
                       WHERE f.season = %s AND e.source = 'live')
    """, (season,))[0][0]
    return "live" if live else "backtest"


def brownlow_games(conn, season: int, round_: int, source: str) -> list[tuple]:
    """(fixture_id, start_time, home_team, away_team, home_score, away_score, home_win_prob) for a round's
    home-and-away games, by start time. Scores are null until the fixture links to a played match; the win chance is
    the stored tip's (the `source` prediction, else the other source's; null when the game has none)."""
    return _all(conn, f"""
        WITH {_SEASON_GAMES}
        SELECT g.fixture_id, g.start_time, h.name, a.name, g.home_score, g.away_score,
               (SELECT p.home_win_prob FROM predictions p WHERE p.fixture_id = g.fixture_id
                ORDER BY (p.source = %(src)s) DESC LIMIT 1)
        FROM season_games g
        JOIN teams h ON h.id = g.home_team_id
        JOIN teams a ON a.id = g.away_team_id
        WHERE g.round = %(r)s
        ORDER BY g.start_time, g.fixture_id
    """, {"s": season, "r": round_, "src": source})


def brownlow_game_players(conn, season: int, round_: int, source: str, per_game: int,
                          counted: bool = False, player: str | None = None) -> list[tuple]:
    """(fixture_id, player_id, name, team, p3, p2, p1, expected_votes, brownlow_votes, outside_top): each of a round's
    games' top `per_game` players by expected votes (`source` estimates), by game then expected votes. When `counted`,
    any other player with Brownlow votes follows (`outside_top`), by votes then expected votes. `player` (a sheet
    cell's player) is always listed in his game, after any of those when outside the top."""
    return _all(conn, f"""
        WITH {_SEASON_GAMES}, ranked AS (
            SELECT g.fixture_id, e.player_id, t.name AS team, e.p3, e.p2, e.p1, e.expected_votes, pm.brownlow_votes,
                   row_number() OVER (PARTITION BY g.fixture_id ORDER BY e.expected_votes DESC, e.player_id) AS place
            FROM season_games g
            JOIN brownlow_estimates e ON e.fixture_id = g.fixture_id AND e.source = %(src)s
            JOIN player_matches pm ON pm.match_id = g.match_id AND pm.player_id = e.player_id
            JOIN teams t ON t.id = pm.team_id
            WHERE g.round = %(r)s
        )
        SELECT r.fixture_id, r.player_id, p.given_name || ' ' || p.surname, r.team, r.p3, r.p2, r.p1,
               r.expected_votes, r.brownlow_votes, r.place > %(n)s AS outside_top
        FROM ranked r JOIN players p ON p.id = r.player_id
        WHERE r.place <= %(n)s OR (%(counted)s AND COALESCE(r.brownlow_votes, 0) > 0) OR r.player_id = %(p)s
        ORDER BY r.fixture_id, (r.place > %(n)s),
                 CASE WHEN r.place > %(n)s THEN r.brownlow_votes END DESC NULLS LAST, r.place
    """, {"s": season, "r": round_, "src": source, "n": per_game, "counted": counted, "p": player})


def fantasy_seasons(conn) -> list[tuple]:
    """(season, source, [after rounds]) — live when a season has live rows, else backtest; newest first."""
    return _all(conn, """
        WITH s AS (
            SELECT season, source, array_agg(DISTINCT after_round ORDER BY after_round) AS rounds
            FROM fantasy_season_projections GROUP BY season, source
        )
        SELECT season, source, rounds FROM s
        WHERE source = 'live' OR NOT EXISTS (SELECT 1 FROM s l WHERE l.season = s.season AND l.source = 'live')
        ORDER BY season DESC
    """, {})


def fantasy_board(conn, season: int, source: str, after_round: int) -> list[tuple]:
    """Season projection rows with the positions and benchmark in force for the next round, and each player's
    home-and-away average and games last season (any club; NULL / 0 with no games)."""
    return _all(conn, """
        WITH pos AS (
            SELECT DISTINCT ON (player_id) player_id, positions, fallback FROM fantasy_positions
            WHERE season = %(s)s
            ORDER BY player_id,
                     CASE WHEN from_round <= %(next)s THEN from_round ELSE -1000 - from_round END DESC
        ), bench AS (
            SELECT DISTINCT ON (player_id) player_id, proj_avg, status FROM fantasy_benchmarks
            WHERE season = %(s)s
            ORDER BY player_id, CASE WHEN round <= %(next)s THEN round ELSE -1000 - round END DESC
        ), last AS (
            SELECT pm.player_id, avg(pm.fantasy_points)::float8 AS avg, count(*)::int AS games
            FROM player_matches pm JOIN matches m ON m.id = pm.match_id
            WHERE m.season = %(s)s - 1 AND NOT m.is_final AND pm.fantasy_points IS NOT NULL
            GROUP BY pm.player_id
        )
        SELECT f.player_id, p.given_name || ' ' || p.surname, t.name, coalesce(pos.positions, '{}'),
               coalesce(pos.fallback, true), f.games_so_far, f.avg_so_far, f.expected_games_remaining,
               f.expected_rest_avg, f.expected_season_avg, f.expected_season_total, f.season_avg_p10,
               f.season_avg_p90, f.season_total_p10, f.season_total_p90, f.chance_next, f.remaining_rounds,
               bench.proj_avg, bench.status, last.avg, coalesce(last.games, 0), f.p_avg_100
        FROM fantasy_season_projections f
        JOIN players p ON p.id = f.player_id
        JOIN teams t ON t.id = f.team_id
        LEFT JOIN pos ON pos.player_id = f.player_id
        LEFT JOIN bench ON bench.player_id = f.player_id
        LEFT JOIN last ON last.player_id = f.player_id
        WHERE f.season = %(s)s AND f.source = %(src)s AND f.after_round = %(r)s
        ORDER BY f.expected_season_avg DESC NULLS LAST, p.surname
    """, {"s": season, "src": source, "r": after_round, "next": after_round + 1})


def season_fixture(conn, season: int) -> list[tuple]:
    """(round, local date, home club, away club) for every home-and-away game of the season, played or not."""
    return _all(conn, """
        SELECT f.round_number, f.local_date, h.name, a.name
        FROM fixtures f JOIN teams h ON h.id = f.home_team_id JOIN teams a ON a.id = f.away_team_id
        WHERE f.season = %s AND NOT f.is_final ORDER BY f.round_number, f.local_date
    """, (season,))


def fantasy_adp(conn, season: int) -> dict[str, dict[str, float]]:
    """Each player's ADP per platform from that platform's latest snapshot this season: player_id -> {platform: adp}."""
    rows = _all(conn, """
        SELECT a.player_id, a.platform, a.adp FROM fantasy_adp a
        JOIN (SELECT platform, max(as_of) AS d FROM fantasy_adp WHERE season = %(s)s GROUP BY platform) l
          ON l.platform = a.platform AND l.d = a.as_of
        WHERE a.season = %(s)s
    """, {"s": season})
    out: dict[str, dict[str, float]] = {}
    for pid, platform, adp in rows:
        out.setdefault(pid, {})[platform] = adp
    return out


def fantasy_market_ranks(conn, season: int) -> dict[str, dict[str, int]]:
    """Each outside source's latest list for the season: source -> {player_id: rank}. For the blend only
    (app/market.py): a source's own ranks are never returned by the API."""
    rows = _all(conn, """
        SELECT r.source, r.player_id, r.rank FROM fantasy_market_ranks r
        JOIN (SELECT source, max(as_of) AS d FROM fantasy_market_ranks WHERE season = %(s)s GROUP BY source) l
          ON l.source = r.source AND l.d = r.as_of
        WHERE r.season = %(s)s
    """, {"s": season})
    out: dict[str, dict[str, int]] = {}
    for source, pid, rank in rows:
        out.setdefault(source, {})[pid] = rank
    return out


def fantasy_injuries(conn, season: int, live: bool, after_round: int | None) -> dict[str, tuple]:
    """The injury list in force for a board: player_id -> (injury, estimated_return, updated_date, kind). Its date is
    today for a live season, and for a backtest the day before the first game after `after_round` (none after the last
    round); the list is the season's latest snapshot on or before it, at most 10 days old."""
    rows = _all(conn, """
        WITH asof AS (
            SELECT CASE WHEN %(live)s THEN CURRENT_DATE
                        ELSE (SELECT min(date) - 1 FROM matches
                              WHERE season = %(s)s AND NOT is_final AND round_number > %(r)s) END AS d
        ), snap AS (
            SELECT max(r.updated_date) AS u FROM injury_reports r, asof
            WHERE r.season = %(s)s AND r.updated_date <= asof.d AND r.updated_date >= asof.d - 10
        )
        SELECT r.player_id, r.injury, r.estimated_return, r.updated_date, r.kind
        FROM injury_reports r JOIN snap ON r.updated_date = snap.u
        WHERE r.season = %(s)s
    """, {"s": season, "live": live, "r": -1 if after_round is None else after_round})
    return {pid: (injury, ret, day, kind) for pid, injury, ret, day, kind in rows}


def injury_reports(conn, season: int) -> dict[str, list[tuple]]:
    """player_id -> [(list date, injury, estimated_return)], ascending, over the season and the one before."""
    found: dict[str, list[tuple]] = {}
    for pid, *report in _all(conn, """
            SELECT player_id, updated_date, injury, estimated_return FROM injury_reports
            WHERE season IN (%(s)s, %(s)s - 1) ORDER BY updated_date""", {"s": season}):
        found.setdefault(pid, []).append(tuple(report))
    return found


def fantasy_player_rounds(conn, season: int, player_id: str) -> list[tuple]:
    return _all(conn, """
        SELECT r.round, r.fixture_id, o.name, r.chance_of_playing, r.expected_score, r.score_sd,
               CASE WHEN f.away_team_id = r.opponent_id THEN TRUE
                    WHEN f.home_team_id = r.opponent_id THEN FALSE END
        FROM fantasy_round_projections r LEFT JOIN teams o ON o.id = r.opponent_id
        LEFT JOIN fixtures f ON f.id = r.fixture_id
        WHERE r.season = %(s)s AND r.player_id = %(p)s ORDER BY r.round
    """, {"s": season, "p": player_id})


def fantasy_player_history(conn, season: int, source: str, player_id: str) -> list[tuple]:
    return _all(conn, """
        SELECT after_round, expected_season_avg, season_avg_p10, season_avg_p90, expected_games_remaining
        FROM fantasy_season_projections
        WHERE season = %(s)s AND source = %(src)s AND player_id = %(p)s ORDER BY after_round
    """, {"s": season, "src": source, "p": player_id})


def fantasy_player_games(conn, season: int, player_id: str) -> list[tuple]:
    return _all(conn, """
        SELECT m.round_number, m.date, pm.fantasy_points, pm.time_on_ground, o.name,
               CASE WHEN pm.team_id = m.home_team_id THEN TRUE WHEN pm.team_id = m.away_team_id THEN FALSE END
        FROM player_matches pm JOIN matches m ON m.id = pm.match_id
        LEFT JOIN teams o ON o.id = CASE WHEN pm.team_id = m.home_team_id THEN m.away_team_id
                                         WHEN pm.team_id = m.away_team_id THEN m.home_team_id END
        WHERE m.season = %(s)s AND NOT m.is_final AND pm.player_id = %(p)s ORDER BY m.date
    """, {"s": season, "p": player_id})


FANTASY_ESTIMATE_STATS = ("kicks", "handballs", "marks", "tackles", "frees_for", "frees_against", "hitouts", "goals",
                          "behinds")


def fantasy_round_estimates(conn, season: int, round_: int) -> list[tuple]:
    """Spec 1 next-game projections of a round's fixtures (live rows, else backtest), by the score shown (the
    wet-adjusted expected score where there is one). Last, his scores before that game, latest first: his last 5, and
    [season, score] for his last 3 against that opponent and at that ground (2012 on, home-and-away, any club he played
    for; null when there are none), then [average, games] this season and last."""
    stats = ", ".join(f"e.{s}" for s in FANTASY_ESTIMATE_STATS)
    return _all(conn, f"""
        WITH src AS (
            SELECT CASE WHEN EXISTS (
                SELECT 1 FROM fantasy_estimates e JOIN fixtures f ON f.id = e.fixture_id
                WHERE f.season = %(s)s AND f.round_number = %(r)s AND e.source = 'live') THEN 'live' ELSE 'backtest' END
        )
        SELECT e.fixture_id, e.player_id, p.given_name || ' ' || p.surname, e.status, e.position, e.expected_tog,
               e.expected_score, e.p10, e.p50, e.p90, {stats}, t.name, e.wet_expected_score,
               form.last, form.opponent, form.venue, form.this_season, form.last_season
        FROM fantasy_estimates e
        JOIN fixtures f ON f.id = e.fixture_id
        JOIN players p ON p.id = e.player_id
        LEFT JOIN teams t ON t.id = COALESCE(
            (SELECT cl.team_id FROM club_lists cl WHERE cl.season = f.season AND cl.player_id = e.player_id
               AND cl.team_id IN (f.home_team_id, f.away_team_id) ORDER BY cl.team_id LIMIT 1),
            (SELECT pm.team_id FROM player_matches pm WHERE pm.match_id = f.match_id AND pm.player_id = e.player_id
             ORDER BY pm.team_id LIMIT 1),
            (SELECT cl.team_id FROM club_lists cl WHERE cl.season = f.season AND cl.player_id = e.player_id
             ORDER BY cl.team_id LIMIT 1))
        LEFT JOIN LATERAL (
            SELECT json_agg(g.score ORDER BY g.n) FILTER (WHERE g.n <= 5) AS last,
                   json_agg(json_build_array(g.season, g.score) ORDER BY g.n) FILTER (WHERE g.met AND g.met_n <= 3) AS opponent,
                   json_agg(json_build_array(g.season, g.score) ORDER BY g.n) FILTER (WHERE g.here AND g.here_n <= 3) AS venue,
                   CASE WHEN count(*) FILTER (WHERE g.season = f.season) > 0 THEN json_build_array(
                     avg(g.score) FILTER (WHERE g.season = f.season), count(*) FILTER (WHERE g.season = f.season)) END AS this_season,
                   CASE WHEN count(*) FILTER (WHERE g.season = f.season - 1) > 0 THEN json_build_array(
                     avg(g.score) FILTER (WHERE g.season = f.season - 1), count(*) FILTER (WHERE g.season = f.season - 1)) END AS last_season
            FROM (
                SELECT x.*, row_number() OVER w AS n, count(*) FILTER (WHERE x.met) OVER w AS met_n,
                       count(*) FILTER (WHERE x.here) OVER w AS here_n
                FROM (
                    SELECT m.id, m.date, m.season, pm.fantasy_points AS score, m.venue_id = f.venue_id AS here,
                           CASE WHEN pm.team_id = m.home_team_id THEN m.away_team_id ELSE m.home_team_id END
                             = CASE t.id WHEN f.home_team_id THEN f.away_team_id WHEN f.away_team_id THEN f.home_team_id END
                             AS met
                    FROM player_matches pm JOIN matches m ON m.id = pm.match_id
                    WHERE pm.player_id = e.player_id AND NOT m.is_final AND m.date < f.local_date
                      AND pm.fantasy_points IS NOT NULL
                ) x WINDOW w AS (ORDER BY x.date DESC, x.id)
            ) g
        ) form ON true
        WHERE f.season = %(s)s AND f.round_number = %(r)s AND e.source = (SELECT * FROM src)
        ORDER BY COALESCE(e.wet_expected_score, e.expected_score) DESC, p.surname
    """, {"s": season, "r": round_})


def fantasy_round_fixtures(conn, season: int, round_: int) -> list[tuple]:
    """Fixtures of a round that have estimates (live rows, else backtest), by start time, with the stored tip's win
    chance and predicted margin (the live tip, else the backtest one), the score once the fixture links to a played
    match (null until then) and its weather on the day (kind, rain, wind; null for a roofed ground or no data)."""
    return _all(conn, """
        WITH src AS (
            SELECT CASE WHEN EXISTS (
                SELECT 1 FROM fantasy_estimates e JOIN fixtures f ON f.id = e.fixture_id
                WHERE f.season = %(s)s AND f.round_number = %(r)s AND e.source = 'live') THEN 'live' ELSE 'backtest' END
        )
        SELECT f.id, f.start_time, h.name, a.name, v.name, tip.home_win_prob, tip.pred_home_margin,
               m.home_goals * 6 + m.home_behinds, m.away_goals * 6 + m.away_behinds, w.kind, w.rain_mm, w.wind_kmh
        FROM fixtures f
        LEFT JOIN fixture_weather w ON w.fixture_id = f.id
        JOIN teams h ON h.id = f.home_team_id JOIN teams a ON a.id = f.away_team_id
        LEFT JOIN venues v ON v.id = f.venue_id
        LEFT JOIN matches m ON m.id = f.match_id
        LEFT JOIN LATERAL (
            SELECT pr.home_win_prob, pr.pred_home_margin FROM predictions pr WHERE pr.fixture_id = f.id
            ORDER BY (pr.source = 'live') DESC LIMIT 1
        ) tip ON true
        WHERE f.season = %(s)s AND f.round_number = %(r)s AND EXISTS (
            SELECT 1 FROM fantasy_estimates e WHERE e.fixture_id = f.id AND e.source = (SELECT * FROM src))
        ORDER BY f.start_time, f.id
    """, {"s": season, "r": round_})


def fantasy_next_estimate(conn, season: int, player_id: str) -> tuple | None:
    """The player's live spec 1 estimate for his next fixture still to be played (or None), with its start time,
    opponent and whether his club is at home (his club: club list, else his latest played club that season)."""
    rows = _all(conn, f"""
        WITH last_club AS (
            SELECT pm.team_id FROM player_matches pm JOIN matches m ON m.id = pm.match_id
            WHERE m.season = %(s)s AND pm.player_id = %(p)s ORDER BY m.date DESC LIMIT 1
        )
        SELECT e.fixture_id, e.status, e.expected_tog, e.expected_score, e.p10, e.p50, e.p90,
               {", ".join(f"e.{s}" for s in FANTASY_ESTIMATE_STATS)}, f.start_time, o.name,
               CASE WHEN f.home_team_id = c.team_id THEN TRUE WHEN f.away_team_id = c.team_id THEN FALSE END
        FROM fantasy_estimates e JOIN fixtures f ON f.id = e.fixture_id
        CROSS JOIN LATERAL (SELECT COALESCE(
            (SELECT cl.team_id FROM club_lists cl WHERE cl.season = f.season AND cl.player_id = e.player_id
               AND cl.team_id IN (f.home_team_id, f.away_team_id) ORDER BY cl.team_id LIMIT 1),
            (SELECT team_id FROM last_club)) AS team_id) c
        LEFT JOIN teams o ON o.id = CASE WHEN f.home_team_id = c.team_id THEN f.away_team_id
                                         WHEN f.away_team_id = c.team_id THEN f.home_team_id END
        WHERE f.season = %(s)s AND e.player_id = %(p)s AND e.source = 'live' AND f.match_id IS NULL
        ORDER BY f.start_time LIMIT 1
    """, {"s": season, "p": player_id})
    return rows[0] if rows else None


def fantasy_backtest_estimate(conn, season: int, player_id: str, after_round: int) -> tuple | None:
    """A backtest season's "next game" seen from after `after_round`: his backtest estimate for his first
    home-and-away game after it (estimates exist for games he played), with its start time, opponent, whether his club
    was at home, the round and what he scored."""
    rows = _all(conn, f"""
        SELECT e.fixture_id, e.status, e.expected_tog, e.expected_score, e.p10, e.p50, e.p90,
               {", ".join(f"e.{s}" for s in FANTASY_ESTIMATE_STATS)}, f.start_time, o.name,
               pm.team_id = f.home_team_id, f.round_number, pm.fantasy_points
        FROM fantasy_estimates e JOIN fixtures f ON f.id = e.fixture_id
        JOIN player_matches pm ON pm.match_id = f.match_id AND pm.player_id = e.player_id
        LEFT JOIN teams o ON o.id = CASE WHEN f.home_team_id = pm.team_id THEN f.away_team_id
                                         WHEN f.away_team_id = pm.team_id THEN f.home_team_id END
        WHERE f.season = %(s)s AND e.player_id = %(p)s AND e.source = 'backtest' AND NOT f.is_final
          AND f.round_number > %(r)s
        ORDER BY f.start_time LIMIT 1
    """, {"s": season, "p": player_id, "r": after_round})
    return rows[0] if rows else None


def trend_seasons(conn) -> list[tuple]:
    """(season, source, rounds earliest first) per season with trends; live first when a season has both."""
    return _all(conn, """
        SELECT season, source, array_agg(DISTINCT after_round ORDER BY after_round)
        FROM player_trends GROUP BY season, source ORDER BY season DESC, source DESC
    """)


def trend_rows(conn, season: int, source: str, after_round: int, window: int) -> list[tuple]:
    """Stored trend rows with the player's name, club, the fantasy positions in force for the next round and his
    expected season average at that point (same source)."""
    return _all(conn, """
        WITH pos AS (
            SELECT DISTINCT ON (player_id) player_id, positions FROM fantasy_positions
            WHERE season = %(s)s
            ORDER BY player_id,
                     CASE WHEN from_round <= %(next)s THEN from_round ELSE -1000 - from_round END DESC
        )
        SELECT t.player_id, p.given_name || ' ' || p.surname, tm.name, coalesce(pos.positions, '{}'), t.games,
               t.season_fp, t.recent_fp, t.impact, t.unusual, t.drivers, t.measures, f.expected_season_avg,
               t.prior_games, t.last_round, t.games_missed
        FROM player_trends t
        JOIN players p ON p.id = t.player_id
        JOIN teams tm ON tm.id = t.team_id
        LEFT JOIN pos ON pos.player_id = t.player_id
        LEFT JOIN fantasy_season_projections f ON f.season = t.season AND f.after_round = t.after_round
             AND f.source = t.source AND f.player_id = t.player_id
        WHERE t.season = %(s)s AND t.source = %(src)s AND t.after_round = %(r)s AND t.window_games = %(w)s
    """, {"s": season, "src": source, "r": after_round, "w": window, "next": after_round + 1})


def role_seasons(conn, first_season: int) -> list[tuple]:
    """(season, latest home-and-away round played) for seasons with any CBA, kick-in or ruck-contest data, newest first."""
    return _all(conn, """
        SELECT m.season, max(m.round_number)
        FROM player_matches pm JOIN matches m ON m.id = pm.match_id
        WHERE NOT m.is_final AND m.season >= %s
          AND (pm.centre_bounce_attendances IS NOT NULL OR pm.kick_ins IS NOT NULL OR pm.ruck_contests IS NOT NULL)
        GROUP BY m.season ORDER BY m.season DESC
    """, (first_season,))


def role_games(conn, season: int) -> list[tuple]:
    """One row per player per home-and-away game of the season: player id, name, club, round, date, CBAs, kick-ins,
    kick-ins played on, ruck contests, AFL Fantasy points, hitouts."""
    return _all(conn, """
        SELECT pm.player_id, p.given_name || ' ' || p.surname, t.name, m.round_number, m.date,
               pm.centre_bounce_attendances, pm.kick_ins, pm.kick_ins_play_on, pm.ruck_contests, pm.fantasy_points,
               pm.hitouts
        FROM player_matches pm
        JOIN matches m ON m.id = pm.match_id
        JOIN teams t ON t.id = pm.team_id
        JOIN players p ON p.id = pm.player_id
        WHERE m.season = %s AND NOT m.is_final
    """, (season,))


def dvp_games(conn, season: int) -> list[tuple]:
    """One row per player per home-and-away game of the season and the one before: player id, the opposing club, his
    club, match, season, round, date, named position, time on ground (%), AFL Fantasy points, centre bounces, ruck
    contests, kick-ins."""
    return _all(conn, """
        SELECT pm.player_id, opp.name, own.name, m.id, m.season, m.round_number, m.date, pm.position,
               pm.time_on_ground, pm.fantasy_points, pm.centre_bounce_attendances, pm.ruck_contests, pm.kick_ins
        FROM player_matches pm
        JOIN matches m ON m.id = pm.match_id
        JOIN teams own ON own.id = pm.team_id
        JOIN teams opp ON opp.id = CASE WHEN pm.team_id = m.home_team_id THEN m.away_team_id ELSE m.home_team_id END
        WHERE m.season IN (%(s)s, %(s)s - 1) AND NOT m.is_final
    """, {"s": season})


def round_start(conn, season: int, round_: int) -> tuple:
    """(the date the round starts, home-and-away rounds with a game played before it that season)."""
    return _all(conn, """
        WITH c AS (SELECT min(local_date) AS day FROM fixtures WHERE season = %(s)s AND round_number = %(r)s)
        SELECT c.day, (SELECT count(DISTINCT m.round_number) FROM matches m
                       WHERE m.season = %(s)s AND NOT m.is_final AND m.date < c.day) FROM c
    """, {"s": season, "r": round_})[0]


def position_seasons(conn, first_season: int) -> list[tuple]:
    """(season, [home-and-away rounds played]) for seasons with AFL Fantasy's own positions, newest first."""
    return _all(conn, """
        SELECT s.season, coalesce(array_agg(DISTINCT m.round_number ORDER BY m.round_number)
                                  FILTER (WHERE pm.match_id IS NOT NULL), '{}')
        FROM (SELECT DISTINCT season FROM fantasy_positions WHERE NOT fallback AND season >= %s) s
        LEFT JOIN matches m ON m.season = s.season AND NOT m.is_final
        LEFT JOIN LATERAL (SELECT match_id FROM player_matches WHERE match_id = m.id LIMIT 1) pm ON true
        GROUP BY s.season ORDER BY s.season DESC
    """, (first_season,))


def positions_in_force(conn, season: int, round_: int) -> dict[str, list[str]]:
    """Each player's AFL Fantasy positions for `round_` (the season's first ones for a round before any); players on our
    own fallback position are left out."""
    return {pid: list(pos) for pid, pos, fallback in _all(conn, """
        SELECT DISTINCT ON (player_id) player_id, positions, fallback FROM fantasy_positions
        WHERE season = %(s)s
        ORDER BY player_id, CASE WHEN from_round <= %(r)s THEN from_round ELSE -1000 - from_round END DESC
    """, {"s": season, "r": round_}) if not fallback}


def latest_positions(conn) -> dict[str, list[str]]:
    """Each player's most recent AFL Fantasy positions, from whichever season he last had them (a former player's
    last ones); our own fallback positions don't count."""
    return {pid: list(pos) for pid, pos in _all(conn, """
        SELECT DISTINCT ON (player_id) player_id, positions FROM fantasy_positions
        WHERE NOT fallback ORDER BY player_id, season DESC, from_round DESC""")}


def position_updates(conn, first_season: int) -> dict[int, list[int]]:
    """season -> the rounds AFL Fantasy's in-season position updates applied from, ascending."""
    found: dict[int, list[int]] = {}
    for season, from_round in _all(conn, """
            SELECT DISTINCT season, from_round FROM fantasy_positions
            WHERE season >= %s AND from_round > 1 AND NOT fallback ORDER BY 1, 2""", (first_season,)):
        found.setdefault(season, []).append(from_round)
    return found


def player_names(conn, player_ids: list[str]) -> dict[str, str]:
    return dict(_all(conn, "SELECT id, given_name || ' ' || surname FROM players WHERE id = ANY(%s)", (player_ids,)))


def list_clubs(conn, season: int) -> dict[str, str]:
    """Each listed player's club in `season`."""
    return dict(_all(conn, "SELECT c.player_id, t.name FROM club_lists c JOIN teams t ON t.id = c.team_id "
                           "WHERE c.season = %s", (season,)))


def role_rows(conn, season: int) -> list[tuple]:
    """out_of_position.RoleRow values for the home-and-away games of the season and the one before."""
    return _all(conn, """
        SELECT pm.player_id, p.given_name || ' ' || p.surname, t.name, m.id, m.season, m.round_number, m.date,
               pm.position, pm.time_on_ground, pm.fantasy_points, pm.centre_bounce_attendances, pm.ruck_contests,
               pm.intercepts, pm.spoils, pm.goals, pm.behinds, pm.kick_ins
        FROM player_matches pm
        JOIN matches m ON m.id = pm.match_id
        JOIN teams t ON t.id = pm.team_id
        JOIN players p ON p.id = pm.player_id
        WHERE m.season IN (%(s)s, %(s)s - 1) AND NOT m.is_final
    """, {"s": season})


def appearances(conn, first_season: int, last_season: int, min_tog: int) -> list[tuple]:
    """with_without.Appearance values: home-and-away games with at least `min_tog`% time on ground."""
    return _all(conn, """
        SELECT pm.player_id, p.given_name || ' ' || p.surname, t.name, pm.match_id, m.date, pm.fantasy_points
        FROM player_matches pm
        JOIN matches m ON m.id = pm.match_id
        JOIN teams t ON t.id = pm.team_id
        JOIN players p ON p.id = pm.player_id
        WHERE m.season BETWEEN %s AND %s AND NOT m.is_final AND pm.time_on_ground >= %s
    """, (first_season, last_season, min_tog))


def club_rows(conn, team: str, first_season: int, last_season: int) -> list[tuple]:
    """with_without.ClubRow values: every player's row in one club's home-and-away games."""
    return _all(conn, """
        SELECT pm.player_id, p.given_name || ' ' || p.surname, m.id, m.season, m.round_number, m.date, opp.name,
               pm.time_on_ground, pm.fantasy_points, pm.centre_bounce_attendances, pm.kick_ins, pm.ruck_contests
        FROM player_matches pm
        JOIN matches m ON m.id = pm.match_id
        JOIN teams own ON own.id = pm.team_id
        JOIN teams opp ON opp.id = CASE WHEN pm.team_id = m.home_team_id THEN m.away_team_id ELSE m.home_team_id END
        JOIN players p ON p.id = pm.player_id
        WHERE own.name = %s AND m.season BETWEEN %s AND %s AND NOT m.is_final
    """, (team, first_season, last_season))


def list_season(conn) -> int | None:
    """The latest season with club lists."""
    return _all(conn, "SELECT max(season) FROM club_lists")[0][0]


def team_names(conn) -> set[str]:
    return {r[0] for r in _all(conn, "SELECT name FROM teams")}


def classic_state(conn, season: int) -> tuple | None:
    """(the latest round with Classic prices, when they were fetched), or None."""
    rows = _all(conn, """SELECT round, max(fetched_at) FROM fantasy_classic_prices WHERE season = %s
                         GROUP BY round ORDER BY round DESC LIMIT 1""", (season,))
    return rows[0] if rows else None


def classic_players(conn, season: int, price_round: int, after_round: int) -> list[tuple]:
    """app.classic.ClassicRow's fields for every priced player."""
    return _all(conn, """
        WITH pos AS (
            SELECT DISTINCT ON (player_id) player_id, positions FROM fantasy_positions
            WHERE season = %(s)s
            ORDER BY player_id, CASE WHEN from_round <= %(next)s THEN from_round ELSE -1000 - from_round END DESC
        ), club AS (
            SELECT DISTINCT ON (player_id) player_id, team_id FROM club_lists WHERE season = %(s)s
            ORDER BY player_id, team_id
        )
        SELECT c.player_id, p.given_name || ' ' || p.surname, t.name, coalesce(pos.positions, '{}'), c.price, b.price,
               v.priced_at, v.breakeven, f.expected_rest_avg, f.expected_games_remaining, c.owned_by
        FROM fantasy_classic_prices c
        JOIN players p ON p.id = c.player_id
        LEFT JOIN fantasy_season_projections f ON f.player_id = c.player_id AND f.season = c.season
            AND f.source = 'live' AND f.after_round = %(after)s
        LEFT JOIN club ON club.player_id = c.player_id
        JOIN teams t ON t.id = coalesce(f.team_id, club.team_id)
        LEFT JOIN pos ON pos.player_id = c.player_id
        LEFT JOIN fantasy_classic_prices b ON b.player_id = c.player_id AND b.season = c.season
            AND b.round = c.round - 1
        LEFT JOIN fantasy_classic_values v ON v.player_id = c.player_id AND v.season = c.season
            AND v.after_round = %(after)s AND v.price = c.price
        WHERE c.season = %(s)s AND c.round = %(r)s
        ORDER BY p.surname, p.given_name, c.player_id
    """, {"s": season, "r": price_round, "after": after_round, "next": after_round + 1})


def classic_projected(conn, season: int, after_round: int, rounds: list[int]) -> dict[str, dict[int, tuple]]:
    """player -> round -> (price, 10th, 90th percentile) once that round's games are played."""
    out: dict[str, dict[int, tuple]] = {}
    for player, r, *figures in _all(conn, """
            SELECT player_id, round, price, price_p10, price_p90 FROM fantasy_classic_price_projections
            WHERE season = %s AND after_round = %s AND round = ANY(%s)""", (season, after_round, rounds)):
        out.setdefault(player, {})[r] = tuple(figures)
    return out


def squad_round_games(conn, season: int) -> list[tuple]:
    """(round, its first bounce, its games as (home, away, start) by start time) from Round 1, home-and-away."""
    return [(r, first, list(zip(homes, aways, starts))) for r, first, homes, aways, starts in _all(conn, """
        SELECT f.round_number, min(f.start_time), array_agg(h.name ORDER BY f.start_time, f.id),
               array_agg(a.name ORDER BY f.start_time, f.id), array_agg(f.start_time ORDER BY f.start_time, f.id)
        FROM fixtures f JOIN teams h ON h.id = f.home_team_id JOIN teams a ON a.id = f.away_team_id
        WHERE f.season = %s AND NOT f.is_final AND f.round_number >= 1
        GROUP BY f.round_number ORDER BY f.round_number""", (season,))]


def squad_projected(conn, season: int, after_round: int) -> dict[str, dict[int, tuple]]:
    """player -> round -> (chance of playing, expected score if he plays) for the rounds after `after_round`."""
    out: dict[str, dict[int, tuple]] = {}
    for player, r, chance, score in _all(conn, """
            SELECT player_id, round, chance_of_playing, expected_score FROM fantasy_round_projections
            WHERE season = %s AND round > %s""", (season, after_round)):
        out.setdefault(player, {})[r] = (chance, score)
    return out


def squad_named(conn, season: int, after_round: int,
                next_round: int) -> tuple[dict[int, dict[str, dict[str, float]]], set[str]]:
    """(round -> club -> player -> chance of playing from a team sheet, the clubs whose own sheet for `next_round` is
    out). A sheet also gives chances for the rounds after it; one the projection (after `after_round`) already knows
    the result of no longer counts."""
    out: dict[int, dict[str, dict[str, float]]] = {}
    sheets: set[str] = set()
    for r, team, player, chance, sheet_round in _all(conn, """
            SELECT n.round, t.name, n.player_id, n.chance, n.sheet_round FROM fantasy_named_chances n
            JOIN teams t ON t.id = n.team_id
            WHERE n.season = %s AND n.sheet_round > %s AND n.sheet_round <= %s""", (season, after_round, next_round)):
        out.setdefault(r, {}).setdefault(team, {})[player] = chance
        if r == sheet_round == next_round:
            sheets.add(team)
    return out, sheets


def squad_recent(conn, season: int, count: int) -> dict[str, list[float]]:
    """Each player's latest `count` home-and-away scores this season, latest first."""
    out: dict[str, list[float]] = {}
    for player, score in _all(conn, """
            SELECT player_id, fantasy_points FROM (
                SELECT pm.player_id, pm.fantasy_points, m.date,
                       row_number() OVER (PARTITION BY pm.player_id ORDER BY m.date DESC) AS n
                FROM player_matches pm JOIN matches m ON m.id = pm.match_id
                WHERE m.season = %s AND NOT m.is_final AND pm.fantasy_points IS NOT NULL) g
            WHERE n <= %s ORDER BY player_id, n""", (season, count)):
        out.setdefault(player, []).append(score)
    return out


def squad_averages(conn, season: int) -> dict[int, dict[str, float]]:
    """season -> player -> home-and-away average, for this season and last."""
    out: dict[int, dict[str, float]] = {}
    for year, player, avg in _all(conn, """
            SELECT m.season, pm.player_id, avg(pm.fantasy_points)::float
            FROM player_matches pm JOIN matches m ON m.id = pm.match_id
            WHERE m.season IN (%s, %s) AND NOT m.is_final AND pm.fantasy_points IS NOT NULL
            GROUP BY m.season, pm.player_id""", (season - 1, season)):
        out.setdefault(year, {})[player] = avg
    return out


def _by_round(rows: list[tuple]) -> dict[int, dict]:
    """(round, player, figure) rows as round -> player -> figure; the first counts where a club played twice."""
    out: dict[int, dict] = {}
    for r, player, figure in rows:
        out.setdefault(r, {}).setdefault(player, figure)
    return out


def squad_past_scores(conn, season: int, rounds: list[int]) -> dict[int, dict[str, float]]:
    """round -> player -> what he scored."""
    return _by_round(_all(conn, """
        SELECT f.round_number, pm.player_id, pm.fantasy_points
        FROM fixtures f JOIN player_matches pm ON pm.match_id = f.match_id
        WHERE f.season = %s AND NOT f.is_final AND f.round_number = ANY(%s) AND pm.fantasy_points IS NOT NULL
        ORDER BY f.start_time, f.id""", (season, rounds)))


def squad_past_ground(conn, season: int, rounds: list[int]) -> dict[int, dict[str, float]]:
    """round -> player -> his time on ground, per cent of the game."""
    return _by_round(_all(conn, """
        SELECT f.round_number, pm.player_id, pm.time_on_ground
        FROM fixtures f JOIN player_matches pm ON pm.match_id = f.match_id
        WHERE f.season = %s AND NOT f.is_final AND f.round_number = ANY(%s) AND pm.time_on_ground IS NOT NULL
        ORDER BY f.start_time, f.id""", (season, rounds)))


def squad_past_projected(conn, season: int, rounds: list[int]) -> dict[int, dict[str, float]]:
    """round -> player -> our live projection, as locked at his first bounce; an emergency has none."""
    return _by_round(_all(conn, """
        SELECT f.round_number, e.player_id, coalesce(e.wet_expected_score, e.expected_score)
        FROM fixtures f JOIN fantasy_estimates e ON e.fixture_id = f.id
        WHERE f.season = %s AND NOT f.is_final AND f.round_number = ANY(%s) AND e.source = 'live'
          AND e.status <> 'emergency'
        ORDER BY f.start_time, f.id""", (season, rounds)))


def squad_past_prices(conn, season: int, rounds: list[int]) -> dict[int, dict[str, int]]:
    """round -> player -> his price for it."""
    return _by_round(_all(conn, """SELECT round, player_id, price FROM fantasy_classic_prices
                                   WHERE season = %s AND round = ANY(%s)""", (season, rounds)))


def squad_prices(conn, season: int, after_round: int) -> dict[str, dict[int, float]]:
    """player -> round -> projected price once its games are played."""
    out: dict[str, dict[int, float]] = {}
    for player, r, price in _all(conn, """
            SELECT player_id, round, price FROM fantasy_classic_price_projections
            WHERE season = %s AND after_round = %s AND round >= 1""", (season, after_round)):
        out.setdefault(player, {})[r] = price
    return out


def squad_magic(conn, season: int, after_round: int) -> dict[int, float]:
    return dict(_all(conn, "SELECT round, magic FROM fantasy_classic_magic WHERE season = %s AND after_round = %s",
                     (season, after_round)))


def remaining_rounds(conn, season: int, after_round: int) -> int:
    """Rounds left to play at the season's live projection after `after_round`."""
    return _all(conn, """SELECT coalesce(max(remaining_rounds), 0) FROM fantasy_season_projections
                         WHERE season = %s AND source = 'live' AND after_round = %s""", (season, after_round))[0][0]
