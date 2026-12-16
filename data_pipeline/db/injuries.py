"""The AFL.com.au injury list: raw snapshots, structured reports, and reads for the projection."""
import pandas as pd
from psycopg2.extras import execute_values

from db.fantasy_lists import _frame, _value

RAW_COLUMNS = ("updated_date", "source", "table_index", "club_hint", "player_name", "injury", "estimated_return")


def read_raw_injury_list(conn) -> pd.DataFrame:
    """Every snapshot's rows; where one updated date was fetched from several captures, only the latest fetched."""
    return _frame(conn, f"""
        WITH pick AS (
            SELECT DISTINCT ON (updated_date) updated_date, source FROM raw_afl_injury_list
            ORDER BY updated_date, fetched_at DESC, source DESC
        )
        SELECT {", ".join(f"r.{c}" for c in RAW_COLUMNS)} FROM raw_afl_injury_list r
        JOIN pick USING (updated_date, source)
        ORDER BY r.updated_date, r.table_index, r.id
    """, RAW_COLUMNS)


def read_named_lists(conn) -> pd.DataFrame:
    """Club lists with names, for matching printed names: season, team, player_id, given_name, surname."""
    return _frame(conn, """
        SELECT c.season, t.name, c.player_id, p.given_name, p.surname
        FROM club_lists c JOIN teams t ON t.id = c.team_id JOIN players p ON p.id = c.player_id
        ORDER BY c.season, t.name, c.player_id
    """, ("season", "team", "player_id", "given_name", "surname"))


def read_club_rounds(conn) -> pd.DataFrame:
    """Each club's home-and-away games by date (played matches, then fixtures not yet played): team, season,
    round_number, date."""
    frame = _frame(conn, """
        SELECT t.name, m.season, m.round_number, m.date FROM matches m
        JOIN teams t ON t.id IN (m.home_team_id, m.away_team_id) WHERE NOT m.is_final
        UNION ALL
        SELECT t.name, f.season, f.round_number, f.local_date FROM fixtures f
        JOIN teams t ON t.id IN (f.home_team_id, f.away_team_id) WHERE NOT f.is_final AND f.match_id IS NULL
    """, ("team", "season", "round_number", "date"))
    frame["date"] = pd.to_datetime(frame["date"])
    return frame.sort_values(["team", "date"], kind="stable").reset_index(drop=True)


def replace_injury_reports(conn, season: int, updated_date, source: str, rows: pd.DataFrame,
                           team_ids: dict[str, int]) -> int:
    values = [(season, updated_date, r.player_id, team_ids[r.team], r.injury, r.estimated_return, r.kind,
               _value(r.weeks_lo), _value(r.weeks_hi), source) for r in rows.itertuples(index=False)]
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM injury_reports WHERE updated_date = %s", (updated_date,))
        if values:
            execute_values(cur, """
                INSERT INTO injury_reports (season, updated_date, player_id, team_id, injury, estimated_return, kind,
                                            weeks_lo, weeks_hi, source) VALUES %s
            """, values)
    return len(values)


def read_injury_reports(conn, season: int | None = None) -> pd.DataFrame:
    """Structured reports (optionally one season's): season, updated_date, player_id, team, injury, estimated_return,
    kind, weeks_lo, weeks_hi."""
    where, params = ("WHERE r.season = %s", (season,)) if season is not None else ("", ())
    frame = _frame(conn, f"""
        SELECT r.season, r.updated_date, r.player_id, t.name, r.injury, r.estimated_return, r.kind, r.weeks_lo,
               r.weeks_hi
        FROM injury_reports r JOIN teams t ON t.id = r.team_id {where}
        ORDER BY r.updated_date, r.player_id
    """, ("season", "updated_date", "player_id", "team", "injury", "estimated_return", "kind", "weeks_lo",
          "weeks_hi"), params)
    frame["updated_date"] = pd.to_datetime(frame["updated_date"])
    return frame.astype({"weeks_lo": "Int64", "weeks_hi": "Int64"})
