"""New players: draft entries, other competitions' stats and listed positions."""
import pandas as pd
from psycopg2.extras import execute_values

from fantasy.scoring import STATS, fantasy_score
from fantasy_projection.drafts import COLUMNS
from fantasy_projection.wafl_names import match_wafl_ids

PRACTICE = "AFLP"


def _frame(conn, sql: str, columns) -> pd.DataFrame:
    with conn.cursor() as cur:
        cur.execute(sql)
        return pd.DataFrame(cur.fetchall(), columns=list(columns))


def read_raw_drafts(conn) -> pd.DataFrame:
    return _frame(conn, "SELECT year, section, pick, player_name, club FROM raw_draft_picks ORDER BY id",
                  ["year", "section", "pick", "player_name", "club"])


def read_squad_names(conn) -> pd.DataFrame:
    return _frame(conn, "SELECT season, provider_id, given_name, surname, team FROM raw_afl_squads ORDER BY id",
                  ["season", "player_id", "given_name", "surname", "team"])


def replace_player_drafts(conn, rows: pd.DataFrame) -> int:
    values = [(r.player_id, int(r.year), r.kind, None if pd.isna(r.pick) else int(r.pick))
              for r in rows[COLUMNS].itertuples(index=False)]
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM player_drafts")
        if values:
            execute_values(cur, "INSERT INTO player_drafts (player_id, year, kind, pick) VALUES %s", values)
    return len(values)


def read_player_drafts(conn) -> pd.DataFrame:
    return _frame(conn, "SELECT player_id, year, kind, pick FROM player_drafts ORDER BY player_id, year, kind", COLUMNS)


def read_listed_positions(conn) -> pd.DataFrame:
    return _frame(conn, "SELECT season, provider_id, afl_position FROM raw_afl_squads ORDER BY id",
                  ["season", "player_id", "afl_position"])


def _other_games(conn) -> pd.DataFrame:
    """One row per player per game with every scoring stat, and its points. A row from the WAFL's own site gets the
    player's AFL id where its name and WAFL club settle it."""
    columns = ["competition", "season", "player_id", "player_name", "club", "tog", *STATS]
    g = _frame(conn, "SELECT competition, season, player_id, player_name, club, time_on_ground, "
                     f"{', '.join(STATS)} "
                     "FROM raw_other_competition_stats ORDER BY id", columns).dropna(subset=list(STATS))
    if g["player_name"].notna().any():
        g = g.assign(player_id=match_wafl_ids(g, read_squad_names(conn)))
    return g.assign(points=fantasy_score(g[list(STATS)].astype(float)).astype(float), tog=g["tog"].astype(float))


def read_other_form(conn) -> tuple[pd.DataFrame, pd.DataFrame]:
    """(state league and under-18 form: competition, season, player_id, games, average; practice matches: season,
    player_id, points, tog). A practice-match row counts only with time on ground above 0: a player who was named but
    never took the field didn't play, so it isn't a score of 0."""
    g = _other_games(conn)
    is_practice = g["competition"] == PRACTICE
    practice, rest = g[is_practice & (g["tog"] > 0)], g[~is_practice]
    form = rest.groupby(["competition", "season", "player_id"])["points"].agg(games="size", average="mean")
    return form.reset_index(), practice.groupby(["season", "player_id"])[["points", "tog"]].mean().reset_index()
