"""Builders for fixture and prediction integration tests."""
from datetime import date, datetime

from db.fixtures import upsert_fixtures
from db.reference import sync_reference_data
from elo.models import MatchResult
from fixture.clean import FixtureGame


def fixture_game(fid: str, start: datetime, home="Sydney", away="Geelong", venue="S.C.G.", **overrides) -> FixtureGame:
    fields = dict(id=fid, season=start.year, round_number=1, round_name="Round 1", is_final=False, start_time=start,
                  time_confirmed=True, local_date=start.date(), home_team=home, away_team=away, venue=venue)
    return FixtureGame(**{**fields, **overrides})


def played_match(game: int, match_date: date, home="Sydney", away="Geelong") -> MatchResult:
    return MatchResult(season=match_date.year, round_number=1, is_final=False, home_team=home, away_team=away,
                       home_goals=12, home_behinds=8, away_goals=10, away_behinds=11, match_id=f"afltables-{game}",
                       date=match_date, venue="S.C.G.", round_code="R1")


def rows(conn, sql: str) -> list[tuple]:
    with conn.cursor() as cur:
        cur.execute(sql)
        return cur.fetchall()


def load_fixtures(conn, games: list[FixtureGame]) -> tuple[dict[str, int], dict[str, int]]:
    team_ids, venue_ids = sync_reference_data(conn)
    upsert_fixtures(conn, games, team_ids, venue_ids)
    return team_ids, venue_ids
