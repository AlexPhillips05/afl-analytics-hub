import pytest

from db.connection import connect, database_url

TABLES = (
    "fantasy_named_chances, fantasy_classic_magic, "
    "raw_fantasy_classic_players, fantasy_classic_prices, fantasy_classic_values, "
    "fantasy_classic_price_projections, "
    "player_drafts, raw_draft_picks, raw_other_competition_stats, fantasy_market_ranks, player_trends, fantasy_round_projections, fantasy_season_projections, fantasy_benchmarks, fantasy_positions, club_lists, "
    "raw_afl_fantasy_players, raw_afl_squads, raw_fantasy_position_lists, raw_afl_injury_list, injury_reports, "
    "fantasy_estimates, raw_afl_lineups, brownlow_projections, brownlow_estimates, player_matches, players, raw_afl_player_stats, raw_coaches_votes, "
    "finals_projections, ladder_projections, market_tips, raw_squiggle_tips, fixture_weather, raw_venue_weather, predictions, elo_current, elo_season_ratings, rating_scale, fixtures, raw_afl_fixture, "
    "elo_ratings, elo_runs, team_match_stats, matches, raw_afltables_results, raw_afltables_player_stats, teams, venues"
)


@pytest.fixture
def db_conn():
    """Connection to the TEST database with every table emptied. Skips if TEST_DATABASE_URL isn't set.

    The schema must already be applied: cd database && npm run migrate:deploy:test
    """
    try:
        url = database_url("TEST_DATABASE_URL")
    except RuntimeError:
        pytest.skip("TEST_DATABASE_URL not set")
    conn = connect(url)
    with conn, conn.cursor() as cur:
        cur.execute("SELECT current_database()")
        name = cur.fetchone()[0]
        # Safety net: never truncate anything that isn't a test database.
        assert name.endswith("_test"), f"refusing to truncate non-test database {name!r}"
        cur.execute(f"TRUNCATE {TABLES} RESTART IDENTITY CASCADE")
    yield conn
    conn.close()
