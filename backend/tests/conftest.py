import psycopg2
import pytest
from fastapi.testclient import TestClient

from app.db import database_url, get_conn
from app.main import app

TABLES = (
    "fantasy_named_chances, fantasy_classic_magic, "
    "raw_fantasy_classic_players, fantasy_classic_prices, fantasy_classic_values, "
    "fantasy_classic_price_projections, "
    "player_drafts, raw_draft_picks, raw_other_competition_stats, fantasy_market_ranks, player_trends, fantasy_adp, fantasy_round_projections, fantasy_season_projections, fantasy_benchmarks, fantasy_positions, club_lists, "
    "raw_afl_fantasy_players, raw_afl_squads, raw_fantasy_position_lists, raw_afl_injury_list, injury_reports, "
    "fantasy_estimates, brownlow_projections, brownlow_estimates, player_matches, players, "
    "finals_projections, ladder_projections, market_tips, raw_squiggle_tips, fixture_weather, raw_venue_weather, predictions, elo_current, elo_season_ratings, rating_scale, fixtures, raw_afl_fixture, "
    "elo_ratings, elo_runs, team_match_stats, matches, raw_afltables_results, raw_afltables_player_stats, teams, venues"
)

# A tiny hand-made world: 2026 backtest (two played games) and 2027 live (round 1 half played, round 2 to come).
SEED = """
INSERT INTO teams (id, name, state) VALUES (1, 'Sydney', 'NSW'), (2, 'Geelong', 'VIC'), (3, 'West Coast', 'WA'),
                                            (4, 'Footscray', 'VIC');
INSERT INTO venues (id, name, state) VALUES (1, 'S.C.G.', 'NSW'), (2, 'Perth Stadium', 'WA');
INSERT INTO matches (id, afltables_game, season, round_number, round_code, is_final, date, venue_id, home_team_id,
                     away_team_id, home_goals, home_behinds, away_goals, away_behinds) VALUES
  ('afltables-1', 1, 2026, 1, 'R2', false, '2026-03-19', 1, 1, 2, 12, 8, 10, 10),   -- Sydney 80 d Geelong 70
  ('afltables-2', 2, 2026, 2, 'R3', false, '2026-03-26', 2, 3, 1, 9, 6, 14, 6),     -- West Coast 60 lost to Sydney 90
  ('afltables-3', 3, 2027, 1, 'R1', false, '2027-03-17', 1, 1, 4, 10, 10, 10, 10);  -- Sydney 70 drew Footscray 70
INSERT INTO fixtures (id, season, round_number, round_name, is_final, start_time, time_confirmed, local_date,
                      home_team_id, away_team_id, venue_id, match_id) VALUES
  ('F26-1', 2026, 1, 'Round 1', false, '2026-03-19 08:30+00', true, '2026-03-19', 1, 2, 1, 'afltables-1'),
  ('F26-2', 2026, 2, 'Round 2', false, '2026-03-26 10:10+00', true, '2026-03-26', 3, 1, 2, 'afltables-2'),
  ('F27-1a', 2027, 1, 'Round 1', false, '2027-03-17 08:30+00', true, '2027-03-17', 1, 4, 1, 'afltables-3'),
  ('F27-1b', 2027, 1, 'Round 1', false, '2027-03-18 09:10+00', true, '2027-03-18', 3, 2, 2, NULL),
  ('F27-2', 2027, 2, 'Round 2', false, '2027-03-25 02:00+00', false, '2027-03-25', 2, 3, NULL, NULL);
INSERT INTO predictions (fixture_id, source, model_version, home_elo, away_elo, home_vai, away_vai, tip_team_id,
                         home_win_prob, pred_home_margin, predicted_at, locked_at) VALUES
  ('F26-1', 'backtest', 'bt', 1550, 1500, 20, 0, 1, 0.75, 6, now(), '2026-03-19 08:30+00'),
  ('F26-2', 'backtest', 'bt', 1520, 1500, 75, 0, 3, 0.60, 5, now(), '2026-03-26 10:10+00'),
  ('F27-1a', 'live', 'v1', 1560, 1500, 20, 0, 1, 0.65, 9, now(), '2027-03-17 08:30+00'),
  ('F27-1b', 'live', 'v1', 1500, 1540, 75, 0, 3, 0.55, 2, now(), NULL),
  ('F27-2', 'live', 'v1', 1540, 1500, 0, 0, 2, 0.58, 4, now(), NULL);
INSERT INTO elo_current (team_id, rating, as_of, config_name) VALUES
  (1, 1580.5, '2027-03-17', 'TUNED_CONFIG'), (2, 1530.0, '2027-03-17', 'TUNED_CONFIG'),
  (3, 1490.0, '2027-03-17', 'TUNED_CONFIG');
INSERT INTO fixtures (id, season, round_number, round_name, is_final, start_time, time_confirmed, local_date,
                      home_team_id, away_team_id, venue_id, match_id) VALUES
  ('F28-1', 2028, 1, 'Round 1', false, '2028-03-16 08:30+00', true, '2028-03-16', 2, 1, NULL, NULL);
INSERT INTO ladder_projections (season, after_round, source, team_id, as_of, simulations, generated_at, expected_wins,
                                expected_points, expected_percentage, p_finals, p_top4, p_first, positions) VALUES
  (2026, -1, 'backtest', 1, NULL, 10000, '2026-03-01 00:00+00', 1.5, 6.0, 110.0, 0.9, 0.9, 0.5, '{0.5,0.3,0.2}'),
  (2026, -1, 'backtest', 2, NULL, 10000, '2026-03-01 00:00+00', 1.0, 4.0, 100.0, 0.6, 0.6, 0.3, '{0.3,0.4,0.3}'),
  (2026, -1, 'backtest', 3, NULL, 10000, '2026-03-01 00:00+00', 0.5, 2.0, 90.0, 0.5, 0.5, 0.2, '{0.2,0.3,0.5}'),
  (2026, 1, 'backtest', 1, '2026-03-19', 10000, '2026-03-01 00:00+00', 1.9, 7.6, 115.0, 1.0, 1.0, 0.7, '{0.7,0.2,0.1}'),
  (2026, 1, 'backtest', 2, '2026-03-19', 10000, '2026-03-01 00:00+00', 0.6, 2.4, 95.0, 0.5, 0.5, 0.1, '{0.1,0.4,0.5}'),
  (2026, 1, 'backtest', 3, '2026-03-19', 10000, '2026-03-01 00:00+00', 0.5, 2.0, 92.0, 0.5, 0.5, 0.2, '{0.2,0.4,0.4}'),
  (2027, 1, 'live', 1, '2027-03-17', 10000, '2027-03-18 00:00+00', 1.6, 8.4, 104.2, 1.0, 1.0, 0.45, '{0.45,0.3,0.15,0.1}'),
  (2027, 1, 'live', 4, '2027-03-17', 10000, '2027-03-18 00:00+00', 0.5, 4.0, 100.0, 1.0, 1.0, 0.1, '{0.1,0.2,0.3,0.4}'),
  (2027, 1, 'live', 2, '2027-03-17', 10000, '2027-03-18 00:00+00', 1.4, 5.6, 101.0, 1.0, 1.0, 0.3, '{0.3,0.3,0.2,0.2}'),
  (2027, 1, 'live', 3, '2027-03-17', 10000, '2027-03-18 00:00+00', 0.6, 2.4, 95.0, 1.0, 1.0, 0.15, '{0.15,0.2,0.35,0.3}'),
  (2028, -1, 'live', 1, NULL, 10000, '2028-03-01 00:00+00', 0.4, 1.6, 98.0, 1.0, 1.0, 0.4, '{0.4,0.6}'),
  (2028, -1, 'live', 2, NULL, 10000, '2028-03-01 00:00+00', 0.6, 2.4, 102.0, 1.0, 1.0, 0.6, '{0.6,0.4}');

-- Rating history: run 'tuned' is the one served; 'tier0' must be ignored. 2026: Sydney 1550 -> 1560 -> 1570,
-- Geelong 1500 -> 1490 (no game after round 1), West Coast 1480 (bye in round 1) -> 1470. 2027: Sydney 1556 -> 1558,
-- Footscray 1500 -> 1498. 2028 (fixtured, unplayed) holds the stored next-game ratings.
INSERT INTO elo_runs (id, name, config) VALUES (1, 'tuned', '{}'), (2, 'tier0', '{}');
INSERT INTO elo_ratings (run_id, match_id, home_rating_pre, away_rating_pre, home_vai, away_vai, expected_home_win_prob,
                         league_avg_conversion, adjusted_margin, actual_home_outcome, rating_change, home_rating_post,
                         away_rating_post) VALUES
  (1, 'afltables-1', 1550, 1500, 20, 0, 0.6, 0.5, 10, 0.6, 10, 1560, 1490),
  (1, 'afltables-2', 1480, 1560, 75, 0, 0.5, 0.5, -30, 0.2, -10, 1470, 1570),
  (1, 'afltables-3', 1556, 1500, 20, 0, 0.6, 0.5, 0, 0.5, 2, 1558, 1498),
  (2, 'afltables-1', 1999, 1999, 0, 0, 0.5, 0.5, 0, 0.5, 0, 1999, 1999);
INSERT INTO rating_scale (id, points_per_elo, source, updated_at) VALUES (1, 0.125, 'margin_model', now());
INSERT INTO elo_season_ratings (season, team_id, rating) VALUES (2028, 1, 1546.4), (2028, 2, 1492.0);
"""


@pytest.fixture
def test_url():
    try:
        return database_url("TEST_DATABASE_URL")
    except RuntimeError:
        pytest.skip("TEST_DATABASE_URL not set")


def _reset(url: str, seed: bool) -> None:
    conn = psycopg2.connect(url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("SELECT current_database()")
            name = cur.fetchone()[0]
            # Safety net: never truncate anything that isn't a test database.
            assert name.endswith("_test"), f"refusing to truncate non-test database {name!r}"
            cur.execute(f"TRUNCATE {TABLES} RESTART IDENTITY CASCADE")
            if seed:
                cur.execute(SEED)
    finally:
        conn.close()


def _client(url: str) -> TestClient:
    def test_conn():
        conn = psycopg2.connect(url)
        conn.set_session(readonly=True, autocommit=True)
        try:
            yield conn
        finally:
            conn.close()

    app.dependency_overrides[get_conn] = test_conn
    return TestClient(app)


@pytest.fixture
def client(test_url):
    """API client on the TEST database, seeded with SEED. The schema must already be applied
    (cd database && npm run migrate:deploy:test)."""
    _reset(test_url, seed=True)
    yield _client(test_url)
    app.dependency_overrides.clear()


@pytest.fixture
def empty_client(test_url):
    _reset(test_url, seed=False)
    yield _client(test_url)
    app.dependency_overrides.clear()
