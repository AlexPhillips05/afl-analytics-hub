"""The Ratings page's stored inputs: the points-per-Elo scale and the latest fixtured season's ratings."""
from datetime import datetime

from psycopg2.extras import execute_values


def replace_rating_scale(conn, points_per_elo: float, source: str, now: datetime) -> None:
    """Store the one points-per-Elo row (id 1), replacing the last run's."""
    with conn, conn.cursor() as cur:
        cur.execute("""
            INSERT INTO rating_scale (id, points_per_elo, source, updated_at) VALUES (1, %s, %s, %s)
            ON CONFLICT (id) DO UPDATE SET points_per_elo = EXCLUDED.points_per_elo, source = EXCLUDED.source,
                                           updated_at = EXCLUDED.updated_at
        """, (points_per_elo, source, now))


def replace_season_ratings(conn, season: int | None, ratings: dict[str, float], team_ids: dict[str, int]) -> int:
    """Replace every row with each club's rating for its next game in `season` (None: nothing is fixtured, store
    nothing). Names not in the teams table (defunct clubs) are skipped."""
    rows = [] if season is None else [(season, team_ids[t], r) for t, r in sorted(ratings.items()) if t in team_ids]
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM elo_season_ratings")
        if rows:
            execute_values(cur, "INSERT INTO elo_season_ratings (season, team_id, rating) VALUES %s", rows)
    return len(rows)
