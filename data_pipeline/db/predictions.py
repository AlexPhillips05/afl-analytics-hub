from datetime import date, datetime

from psycopg2.extras import Json, execute_values

from predictions.build import BACKTEST, LIVE, Prediction

PREDICTION_COLUMNS = (
    "fixture_id", "source", "model_version", "home_elo", "away_elo", "home_vai", "away_vai", "tip_team_id",
    "home_win_prob", "pred_home_margin", "home_lineup", "away_lineup", "lineup_source", "lineup_notes",
    "pred_total", "margin_spread", "rain_points",
    "predicted_at", "locked_at",
)


def _row(p: Prediction, team_ids: dict[str, int], predicted_at: datetime, locked_at: datetime | None) -> tuple:
    return (p.fixture_id, p.source, p.model_version, p.home_elo, p.away_elo, p.home_vai, p.away_vai,
            team_ids[p.tip_team], p.home_win_prob, p.pred_home_margin, p.home_lineup, p.away_lineup,
            p.lineup_source, None if p.lineup_notes is None else Json(p.lineup_notes),
            p.pred_total, p.margin_spread, p.rain_points, predicted_at, locked_at)


def read_upcoming_fixtures(conn, now: datetime) -> list[tuple]:
    """Fixtures still to be played: (id, season, home, away, venue or None), in start-time order."""
    with conn.cursor() as cur:
        cur.execute("""
            SELECT f.id, f.season, ht.name, at.name, v.name
            FROM fixtures f
            JOIN teams ht ON ht.id = f.home_team_id
            JOIN teams at ON at.id = f.away_team_id
            LEFT JOIN venues v ON v.id = f.venue_id
            WHERE f.match_id IS NULL AND f.start_time > %s
            ORDER BY f.start_time, f.id
        """, (now,))
        return cur.fetchall()


def lock_started(conn, now: datetime) -> int:
    """Freeze every unlocked live prediction whose game has started or has a result. Returns rows locked."""
    with conn, conn.cursor() as cur:
        cur.execute("""
            UPDATE predictions p SET locked_at = %s
            FROM fixtures f
            WHERE p.fixture_id = f.id AND p.source = %s AND p.locked_at IS NULL
              AND (f.start_time <= %s OR f.match_id IS NOT NULL)
        """, (now, LIVE, now))
        return cur.rowcount


def upsert_live(conn, predictions: list[Prediction], team_ids: dict[str, int], now: datetime) -> int:
    """Insert or refresh live predictions. A locked row is never changed. Returns rows inserted or updated."""
    rows = [_row(p, team_ids, now, None) for p in predictions]
    updates = ", ".join(f"{c} = EXCLUDED.{c}" for c in PREDICTION_COLUMNS[2:-1])
    with conn, conn.cursor() as cur:
        # RETURNING counts every page (cur.rowcount only reports execute_values' last page of 100).
        stored = execute_values(cur, f"""
            INSERT INTO predictions ({', '.join(PREDICTION_COLUMNS)}) VALUES %s
            ON CONFLICT (fixture_id, source) DO UPDATE SET {updates}
            WHERE predictions.locked_at IS NULL
            RETURNING fixture_id
        """, rows, fetch=True)
    return len(stored)


def read_linked_fixtures(conn, first_season: int, last_season: int) -> list[tuple]:
    """Played fixtures in a season range: (fixture id, match id, start time)."""
    with conn.cursor() as cur:
        cur.execute("""
            SELECT id, match_id, start_time FROM fixtures
            WHERE match_id IS NOT NULL AND season BETWEEN %s AND %s
            ORDER BY start_time, id
        """, (first_season, last_season))
        return cur.fetchall()


def replace_backtest(conn, predictions: list[Prediction], team_ids: dict[str, int],
                     locked_at: dict[str, datetime], now: datetime) -> int:
    """Replace every backtest prediction (live rows untouched). Each is locked at its game's start time."""
    rows = [_row(p, team_ids, now, locked_at[p.fixture_id]) for p in predictions]
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM predictions WHERE source = %s", (BACKTEST,))
        execute_values(cur, f"INSERT INTO predictions ({', '.join(PREDICTION_COLUMNS)}) VALUES %s", rows)
    return len(rows)


def replace_elo_current(conn, ratings: dict[str, float], team_ids: dict[str, int], as_of: date,
                        config_name: str) -> int:
    """Store each current team's latest rating (teams not in the teams table, i.e. defunct names, are skipped)."""
    rows = [(team_ids[t], r, as_of, config_name) for t, r in sorted(ratings.items()) if t in team_ids]
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM elo_current")
        execute_values(cur, "INSERT INTO elo_current (team_id, rating, as_of, config_name) VALUES %s", rows)
    return len(rows)
