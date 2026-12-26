"""Market tips (display only): raw Squiggle rows in, fixture-linked tips out."""
from market.link import FixtureKey, MarketRow, MarketTip

PUNTERS = "punters"


def read_raw_market_tips(conn) -> list[MarketRow]:
    """raw_squiggle_tips rows, oldest game first."""
    with conn.cursor() as cur:
        cur.execute("""SELECT game_id, year, date, hteam, ateam, hconfidence, hmargin FROM raw_squiggle_tips
                       ORDER BY date, game_id""")
        return [MarketRow(*r) for r in cur.fetchall()]


def read_fixture_keys(conn, seasons) -> list[FixtureKey]:
    """Fixtures of the given seasons, AFL Tables names."""
    with conn.cursor() as cur:
        cur.execute("""SELECT f.id, f.season, f.local_date, ht.name, at.name FROM fixtures f
                       JOIN teams ht ON ht.id = f.home_team_id JOIN teams at ON at.id = f.away_team_id
                       WHERE f.season = ANY(%s)""", (sorted(set(seasons)),))
        return [FixtureKey(*r) for r in cur.fetchall()]


def replace_market_tips(conn, tips: list[MarketTip], source: str = PUNTERS) -> int:
    """Replace every market tip of `source` in one transaction; returns the rows written."""
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM market_tips WHERE source = %s", (source,))
        cur.executemany("""
            INSERT INTO market_tips (fixture_id, source, home_win_prob, pred_home_margin, squiggle_game_id)
            VALUES (%s, %s, %s, %s, %s)
            ON CONFLICT (fixture_id, source) DO UPDATE SET home_win_prob = EXCLUDED.home_win_prob,
                pred_home_margin = EXCLUDED.pred_home_margin, squiggle_game_id = EXCLUDED.squiggle_game_id
        """, [(t.fixture_id, source, t.home_win_prob, t.pred_home_margin, t.squiggle_game_id) for t in tips])
    return len(tips)
