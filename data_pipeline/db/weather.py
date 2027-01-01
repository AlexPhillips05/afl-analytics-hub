"""Weather reads and writes: raw daily rows by ground, fixtures' days, fixture_weather."""
import pandas as pd


def _frame(conn, sql: str, columns: list[str], params=()) -> pd.DataFrame:
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return pd.DataFrame(cur.fetchall(), columns=columns)


def read_raw_weather(conn) -> pd.DataFrame:
    return _frame(conn, "SELECT venue, date, kind, rain_mm, wind_kmh FROM raw_venue_weather",
                  ["venue", "date", "kind", "rain_mm", "wind_kmh"])


def read_fixture_days(conn) -> pd.DataFrame:
    """Every fixture with a ground: (fixture_id, venue (AFL Tables name), local_date)."""
    return _frame(conn, """SELECT f.id, v.name, f.local_date FROM fixtures f JOIN venues v ON v.id = f.venue_id""",
                  ["fixture_id", "venue", "local_date"])


def read_fixture_rain(conn, observed_only: bool = False) -> dict[str, float]:
    """Rain on the day (mm) by fixture id: observed, else (unless `observed_only`) the latest forecast."""
    with conn, conn.cursor() as cur:      # its own transaction: a failure here leaves the connection usable
        cur.execute("SELECT fixture_id, rain_mm FROM fixture_weather WHERE rain_mm IS NOT NULL"
                    + (" AND kind = 'observed'" if observed_only else ""))
        return {fixture_id: float(mm) for fixture_id, mm in cur.fetchall()}


def read_match_weather(conn, first_season: int) -> pd.DataFrame:
    """Played matches from `first_season` with their observed daily weather (NaN: roofed ground or no data)."""
    return _frame(conn, """
        SELECT m.id, m.season, m.is_final, v.name, w.rain_mm
        FROM matches m JOIN venues v ON v.id = m.venue_id
        LEFT JOIN raw_venue_weather w ON w.venue = v.name AND w.date = m.date AND w.kind = 'observed'
        WHERE m.season >= %s
    """, ["match_id", "season", "is_final", "venue", "rain_mm"], (first_season,))


def replace_fixture_weather(conn, rows: pd.DataFrame) -> int:
    """Replace every fixture_weather row in one transaction."""
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM fixture_weather")
        cur.executemany("INSERT INTO fixture_weather (fixture_id, kind, rain_mm, wind_kmh) VALUES (%s, %s, %s, %s)",
                        [(r.fixture_id, r.kind, None if pd.isna(r.rain_mm) else float(r.rain_mm),
                          None if pd.isna(r.wind_kmh) else float(r.wind_kmh)) for r in rows.itertuples()])
    return len(rows)


def read_wet_candidates(conn, now) -> pd.DataFrame:
    """Fantasy estimates the wet adjustment may write: every backtest row, and live rows whose fixture is still to
    start (a started live row is locked). With the fixture's rain on the day (NaN: no weather)."""
    from fantasy.scoring import STATS

    return _frame(conn, f"""
        SELECT e.fixture_id, e.player_id, e.source, e.expected_score, {', '.join(f'e.{s}' for s in STATS)}, w.rain_mm
        FROM fantasy_estimates e JOIN fixtures f ON f.id = e.fixture_id
        LEFT JOIN fixture_weather w ON w.fixture_id = f.id
        WHERE e.source = 'backtest' OR (f.start_time > %s AND f.match_id IS NULL)
    """, ["fixture_id", "player_id", "source", "expected_score", *STATS, "rain_mm"], (now,))


def write_wet_scores(conn, rows: pd.DataFrame) -> int:
    """Set wet_expected_score (None clears it) for each (fixture_id, player_id, source) in `rows`, one transaction."""
    from psycopg2.extras import execute_values

    values = [(r.fixture_id, r.player_id, r.source, None if r.wet is None or pd.isna(r.wet) else float(r.wet))
              for r in rows.itertuples()]
    with conn, conn.cursor() as cur:
        execute_values(cur, """
            UPDATE fantasy_estimates e SET wet_expected_score = v.wet
            FROM (VALUES %s) AS v (fixture_id, player_id, source, wet)
            WHERE e.fixture_id = v.fixture_id AND e.player_id = v.player_id AND e.source = v.source
        """, values, template="(%s, %s, %s, %s::double precision)")
    return len(values)
