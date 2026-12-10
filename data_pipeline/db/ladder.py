"""Reads for the ladder projection and the writer for ladder_projections."""
from dataclasses import dataclass
from datetime import date, datetime

from psycopg2.extras import execute_values

from ladder.simulate import Projection, Remaining
from ladder.standings import Game
from predictions.build import LIVE


@dataclass(frozen=True)
class LadderInputs:
    played: list[Game]           # home-and-away results so far
    remaining: list[Remaining]   # unplayed home-and-away fixtures with their live prediction
    teams: list[str]             # every club in the season, in name order
    as_of: date | None           # date of the last result; None before the season starts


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
    return LadderInputs(
        played=[Game(h, a, hs, as_) for h, a, hs, as_, _ in played],
        remaining=[Remaining(h, a, prob, margin) for _, h, a, prob, margin in remaining],
        teams=[name for (name,) in clubs],
        as_of=played[-1][4] if played else None,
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


def replace_projections(conn, season: int, projections: list[Projection], team_ids: dict[str, int],
                        as_of: date | None, simulations: int, generated_at: datetime) -> int:
    """Replace the season's projection rows in one transaction. Returns rows written."""
    rows = [(season, team_ids[p.team], as_of, simulations, generated_at, p.expected_wins, p.expected_points,
             p.expected_percentage, p.finals, p.top4, p.first, list(p.positions)) for p in projections]
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM ladder_projections WHERE season = %s", (season,))
        execute_values(cur, """
            INSERT INTO ladder_projections (season, team_id, as_of, simulations, generated_at, expected_wins,
                expected_points, expected_percentage, p_finals, p_top4, p_first, positions) VALUES %s
        """, rows)
    return len(rows)
