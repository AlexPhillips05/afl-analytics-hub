"""AFL Fantasy Classic: prices per round, our values and projected prices."""
import pandas as pd
from psycopg2.extras import execute_values

RAW_COLUMNS = ("season", "fantasy_id", "given_name", "surname", "positions", "status", "round", "price", "owned_by",
               "fetched_at")


def _none(v):
    return None if pd.isna(v) else v


def read_raw_classic(conn) -> pd.DataFrame:
    with conn.cursor() as cur:
        cur.execute(f"SELECT {', '.join(RAW_COLUMNS)} FROM raw_fantasy_classic_players ORDER BY id")
        return pd.DataFrame(cur.fetchall(), columns=list(RAW_COLUMNS))


def store_prices(conn, season: int, rows: pd.DataFrame) -> tuple[int, int]:
    """Replace the latest round's prices; an earlier round already stored is never changed, only gaps in it filled.
    A file older than what is stored changes nothing. Returns (the file's latest round, rows written)."""
    latest = int(rows["round"].max())
    values = [(season, int(r.round), r.player_id, int(r.price), _none(r.status) if r.round == latest else None,
               _none(r.owned_by), r.fetched_at) for r in rows.itertuples(index=False)]
    with conn, conn.cursor() as cur:
        cur.execute("SELECT max(round) FROM fantasy_classic_prices WHERE season = %s", (season,))
        stored = cur.fetchone()[0]
        if stored is not None and stored > latest:
            return latest, 0
        cur.execute("DELETE FROM fantasy_classic_prices WHERE season = %s AND round = %s", (season, latest))
        written = execute_values(cur, """
            INSERT INTO fantasy_classic_prices (season, round, player_id, price, status, owned_by, fetched_at) VALUES %s
            ON CONFLICT DO NOTHING RETURNING 1""", values, page_size=5000, fetch=True)
    return latest, len(written)


def read_prices(conn, season: int, round_: int | None = None) -> tuple[int | None, dict[str, int]]:
    """(round, each player's price for it): the latest round stored, or `round_`."""
    with conn.cursor() as cur:
        if round_ is None:
            cur.execute("SELECT max(round) FROM fantasy_classic_prices WHERE season = %s", (season,))
            round_ = cur.fetchone()[0]
        cur.execute("SELECT player_id, price FROM fantasy_classic_prices WHERE season = %s AND round = %s",
                    (season, round_))
        return round_, dict(cur.fetchall())


def read_all_prices(conn, season: int) -> dict[int, dict[str, int]]:
    """round -> player -> his price for it, every round stored."""
    out: dict[int, dict[str, int]] = {}
    with conn.cursor() as cur:
        cur.execute("SELECT round, player_id, price FROM fantasy_classic_prices WHERE season = %s", (season,))
        for r, player, price in cur.fetchall():
            out.setdefault(r, {})[player] = price
    return out


def read_starts(conn, seasons) -> pd.DataFrame:
    """game_key, season, round_number, team, start_ms (epoch): one row per club per played home-and-away game. Rounds
    as in `matches`, where a postponed Opening Round game stays Round 0."""
    with conn.cursor() as cur:
        cur.execute("""
            SELECT m.id, m.season, m.round_number, t.name, (extract(epoch FROM f.start_time) * 1000)::bigint
            FROM fixtures f JOIN matches m ON m.id = f.match_id
            JOIN teams t ON t.id IN (m.home_team_id, m.away_team_id)
            WHERE NOT m.is_final AND m.season = ANY(%s) ORDER BY f.start_time, m.id, t.name""", (list(seasons),))
        return pd.DataFrame(cur.fetchall(), columns=["game_key", "season", "round_number", "team", "start_ms"])


def replace_projection(conn, season: int, after_round: int, values: pd.DataFrame, prices: pd.DataFrame,
                       magic: dict[int, float] | None = None) -> int:
    """Replace our values, projected prices and magic numbers (round -> dollars per point) as at this round (any may be
    empty). Returns the players written."""
    key = (season, after_round)
    with conn, conn.cursor() as cur:
        for table in ("fantasy_classic_values", "fantasy_classic_price_projections", "fantasy_classic_magic"):
            cur.execute(f"DELETE FROM {table} WHERE season = %s AND after_round = %s", key)
        if magic:
            execute_values(cur, "INSERT INTO fantasy_classic_magic (season, after_round, round, magic) VALUES %s",
                           [(*key, int(r), float(m)) for r, m in magic.items()])
        if len(values):
            execute_values(cur, "INSERT INTO fantasy_classic_values (season, after_round, player_id, price, priced_at, "
                                "breakeven) VALUES %s",
                           [(*key, r.player_id, int(r.price), float(r.priced_at),
                             None if pd.isna(r.breakeven) else float(r.breakeven))
                            for r in values.itertuples(index=False)])
        if len(prices):
            execute_values(cur, "INSERT INTO fantasy_classic_price_projections (season, after_round, player_id, round, "
                                "price, price_p10, price_p90) VALUES %s",
                           [(*key, r.player_id, int(r.round), float(r.price), float(r.price_p10), float(r.price_p90))
                            for r in prices.itertuples(index=False)], page_size=5000)
    return len(values)
