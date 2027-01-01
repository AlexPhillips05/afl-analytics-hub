"""Reads for the ladder projection and the writer for ladder_projections."""
from dataclasses import dataclass
from datetime import date, datetime

import pandas as pd
from psycopg2.extras import execute_values

from ladder.finals import FinalsChance
from ladder.finals_state import Tip
from ladder.simulate import Projection, Remaining
from ladder.standings import Game
from predictions.build import BACKTEST, LIVE


@dataclass(frozen=True)
class LadderInputs:
    played: list[Game]           # home-and-away results so far
    remaining: list[Remaining]   # unplayed home-and-away fixtures with their live prediction
    teams: list[str]             # every club in the season, in name order
    as_of: date | None           # date of the last result; None before the season starts
    after_round: int             # latest home-and-away round with a result; -1 before the season


def _all(conn, sql: str, params: tuple = ()) -> list[tuple]:
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return cur.fetchall()


def latest_fixture_season(conn) -> int | None:
    return _all(conn, "SELECT max(season) FROM fixtures")[0][0]


def read_ladder_inputs(conn, season: int) -> LadderInputs:
    played = _all(conn, """
        SELECT ht.name, at.name, m.home_goals * 6 + m.home_behinds, m.away_goals * 6 + m.away_behinds, m.date
        FROM matches m JOIN teams ht ON ht.id = m.home_team_id JOIN teams at ON at.id = m.away_team_id
        WHERE m.season = %s AND NOT m.is_final
        ORDER BY m.date, m.id
    """, (season,))
    remaining = _all(conn, """
        SELECT f.id, ht.name, at.name, p.home_win_prob, p.pred_home_margin
        FROM fixtures f
        JOIN teams ht ON ht.id = f.home_team_id JOIN teams at ON at.id = f.away_team_id
        LEFT JOIN predictions p ON p.fixture_id = f.id AND p.source = %s
        WHERE f.season = %s AND NOT f.is_final AND f.match_id IS NULL
        ORDER BY f.start_time, f.id
    """, (LIVE, season))
    missing = [fid for fid, *_, prob, _margin in remaining if prob is None]
    if missing:
        raise ValueError(f"No live prediction for {len(missing)} unplayed fixture(s), e.g. {missing[0]}: "
                         "run predict_round.py first")
    clubs = _all(conn, """
        SELECT t.name FROM teams t WHERE t.id IN (
            SELECT home_team_id FROM fixtures WHERE season = %s AND NOT is_final
            UNION SELECT away_team_id FROM fixtures WHERE season = %s AND NOT is_final
            UNION SELECT home_team_id FROM matches WHERE season = %s AND NOT is_final
            UNION SELECT away_team_id FROM matches WHERE season = %s AND NOT is_final)
        ORDER BY t.name COLLATE "C"
    """, (season,) * 4)
    latest = _all(conn, "SELECT coalesce(max(round_number), -1) FROM matches WHERE season = %s AND NOT is_final",
                  (season,))[0][0]
    return LadderInputs(
        played=[Game(h, a, hs, as_) for h, a, hs, as_, _ in played],
        remaining=[Remaining(h, a, prob, margin) for _, h, a, prob, margin in remaining],
        teams=[name for (name,) in clubs],
        as_of=played[-1][4] if played else None,
        after_round=latest,
    )


def mean_total(conn, before_season: int) -> float:
    """Average home-and-away total score in the last season before `before_season` that has results."""
    (value,) = _all(conn, """
        SELECT avg(home_goals * 6 + home_behinds + away_goals * 6 + away_behinds)::float FROM matches
        WHERE NOT is_final AND season = (SELECT max(season) FROM matches WHERE season < %s)
    """, (before_season,))[0]
    if value is None:
        raise ValueError(f"No results before {before_season} to take an average game total from")
    return value


_INSERT = """
    INSERT INTO ladder_projections (season, after_round, source, team_id, as_of, simulations, generated_at,
        expected_wins, expected_points, expected_percentage, p_finals, p_top4, p_first, positions) VALUES %s
"""


def _rows(season, after_round, source, projections, team_ids, as_of, simulations, generated_at):
    return [(season, after_round, source, team_ids[p.team], as_of, simulations, generated_at, p.expected_wins,
             p.expected_points, p.expected_percentage, p.finals, p.top4, p.first, list(p.positions))
            for p in projections]


def replace_projections(conn, season: int, projections: list[Projection], team_ids: dict[str, int],
                        as_of: date | None, simulations: int, generated_at: datetime, after_round: int,
                        source: str = LIVE) -> int:
    """Replace one round's projection rows (season, after_round, source) in one transaction. Returns rows written."""
    rows = _rows(season, after_round, source, projections, team_ids, as_of, simulations, generated_at)
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM ladder_projections WHERE season = %s AND after_round = %s AND source = %s",
                    (season, after_round, source))
        execute_values(cur, _INSERT, rows)
    return len(rows)


def replace_backtest_projections(conn, runs: list[tuple[int, int, date | None, list[Projection]]],
                                 team_ids: dict[str, int], simulations: int, generated_at: datetime) -> int:
    """Replace every backtest projection row with `runs` = (season, after_round, as_of, projections)."""
    if not runs:
        raise ValueError("no backtest runs to write")
    rows = [r for season, after_round, as_of, projections in runs
            for r in _rows(season, after_round, BACKTEST, projections, team_ids, as_of, simulations, generated_at)]
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM ladder_projections WHERE source = %s", (BACKTEST,))
        execute_values(cur, _INSERT, rows)
    return len(rows)


def read_fantasy_backtest_rows(conn, seasons: list[int]) -> pd.DataFrame:
    """Backtest fantasy season-projection rows (each player's expected games left after each round) for `seasons`."""
    rows = _all(conn, """
        SELECT f.season, f.after_round, t.name, f.player_id, f.expected_games_remaining
        FROM fantasy_season_projections f JOIN teams t ON t.id = f.team_id
        WHERE f.source = 'backtest' AND f.season = ANY(%s)
        ORDER BY f.season, f.after_round, t.name, f.player_id
    """, (list(seasons),))
    return pd.DataFrame(rows, columns=["season", "after_round", "team", "player_id", "expected_games_remaining"])


def read_season_tips(conn, season: int, source: str) -> list[Tip]:
    """Every stored tip of a season with its lineup adjustments, in round order."""
    return [Tip(*row) for row in _all(conn, """
        SELECT f.round_number, ht.name, at.name, p.home_win_prob, coalesce(p.home_lineup, 0), coalesce(p.away_lineup, 0),
               f.match_id IS NOT NULL
        FROM predictions p JOIN fixtures f ON f.id = p.fixture_id
        JOIN teams ht ON ht.id = f.home_team_id JOIN teams at ON at.id = f.away_team_id
        WHERE f.season = %s AND p.source = %s
        ORDER BY f.round_number, f.start_time, f.id
    """, (season, source))]


_INSERT_FINALS = """
    INSERT INTO finals_projections (season, after_round, source, team_id, as_of, simulations, generated_at,
        p_finals, p_top4, p_last8, p_last6, p_prelim, p_grand_final, p_premier) VALUES %s
"""


def _finals_rows(season, after_round, source, chances, team_ids, as_of, simulations, generated_at):
    return [(season, after_round, source, team_ids[c.team], as_of, simulations, generated_at, c.finals, c.top4,
             c.last8, c.last6, c.prelim, c.grand_final, c.premier) for c in chances]


def replace_finals(conn, season: int, chances: list[FinalsChance], team_ids: dict[str, int], as_of: date | None,
                   simulations: int, generated_at: datetime, after_round: int, source: str = LIVE) -> int:
    """Replace one point's finals chances (season, after_round, source) in one transaction. Returns rows written."""
    rows = _finals_rows(season, after_round, source, chances, team_ids, as_of, simulations, generated_at)
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM finals_projections WHERE season = %s AND after_round = %s AND source = %s",
                    (season, after_round, source))
        execute_values(cur, _INSERT_FINALS, rows)
    return len(rows)


def replace_backtest_finals(conn, runs: list[tuple[int, int, date | None, list[FinalsChance]]],
                            team_ids: dict[str, int], simulations: int, generated_at: datetime) -> int:
    """Replace every backtest finals row with `runs` = (season, after_round, as_of, chances)."""
    if not runs:
        raise ValueError("no backtest runs to write")
    rows = [r for season, after_round, as_of, chances in runs
            for r in _finals_rows(season, after_round, BACKTEST, chances, team_ids, as_of, simulations, generated_at)]
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM finals_projections WHERE source = %s", (BACKTEST,))
        execute_values(cur, _INSERT_FINALS, rows)
    return len(rows)
