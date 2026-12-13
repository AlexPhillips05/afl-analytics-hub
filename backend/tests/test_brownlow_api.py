import psycopg2
import pytest

# 2026 (counted, backtest only): rounds 1 and 2. 2027 (live, round 1) also has a stale backtest row to ignore.
BROWNLOW = """
INSERT INTO players (id, given_name, surname) VALUES ('p1', 'Isaac', 'Heeney'), ('p2', 'Tom', 'Stewart'),
                                                     ('p3', 'Jack', 'Silvagni');
INSERT INTO player_matches (match_id, player_id, team_id, brownlow_votes) VALUES
  ('afltables-1', 'p1', 1, 3), ('afltables-1', 'p2', 2, 1), ('afltables-2', 'p1', 1, 2);
INSERT INTO brownlow_projections (season, round, source, player_id, team_id, votes_so_far, expected_total, low, high,
                                  p_win, p_top3, ineligible, simulations, generated_at, model_version) VALUES
  (2026, 1, 'backtest', 'p1', 1, 2.1, 20.0, 14, 26, 0.6, 0.8, false, 10000, '2026-03-20 00:00+00', 'bt'),
  (2026, 1, 'backtest', 'p2', 2, 1.0, 12.0, 8, 16, null, 0.3, true, 10000, '2026-03-20 00:00+00', 'bt'),
  (2026, 2, 'backtest', 'p1', 1, 4.0, 21.0, 16, 26, 0.7, 0.85, false, 10000, '2026-03-27 00:00+00', 'bt'),
  (2026, 2, 'backtest', 'p2', 2, 1.0, 11.0, 7, 15, null, 0.2, true, 10000, '2026-03-27 00:00+00', 'bt'),
  (2027, 1, 'live', 'p3', 1, 2.5, 18.0, 12, 24, 0.4, 0.6, false, 10000, '2027-03-18 00:00+00', 'v1'),
  (2027, 1, 'backtest', 'p1', 1, 0.0, 1.0, 0, 2, 0.0, 0.0, false, 10000, '2027-03-18 00:00+00', 'bt');
"""


@pytest.fixture
def brownlow_client(client, test_url):
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute(BROWNLOW)
    finally:
        conn.close()
    return client


def test_seasons_prefer_live_rows(brownlow_client):
    assert brownlow_client.get("/api/brownlow/seasons").json() == [
        {"season": 2028, "source": "live", "rounds": []},
        {"season": 2027, "source": "live", "rounds": [1]},
        {"season": 2026, "source": "backtest", "rounds": [1, 2]}]


def test_leaderboard_defaults_to_the_latest_round_with_actual_votes_once_counted(brownlow_client):
    body = brownlow_client.get("/api/brownlow", params={"season": 2026}).json()
    assert (body["season"], body["round"], body["source"], body["simulations"]) == (2026, 2, "backtest", 10000)
    first, second = body["players"]
    assert (first["name"], first["team"], first["expected_total"], first["p_win"], first["actual_votes"]) == (
        "Isaac Heeney", "Sydney", 21.0, 0.7, 5)
    assert (second["name"], second["ineligible"], second["p_win"], second["actual_votes"]) == (
        "Tom Stewart", True, None, 1)


def test_live_leaderboard_has_no_actual_votes(brownlow_client):
    body = brownlow_client.get("/api/brownlow", params={"season": 2027}).json()
    assert body["source"] == "live"
    assert [(p["name"], p["actual_votes"]) for p in body["players"]] == [("Jack Silvagni", None)]


def test_earlier_round_and_missing_season(brownlow_client):
    body = brownlow_client.get("/api/brownlow", params={"season": 2026, "round": 1}).json()
    assert [p["expected_total"] for p in body["players"]] == [20.0, 12.0]
    assert brownlow_client.get("/api/brownlow", params={"season": 2019}).status_code == 404


def test_history_tracks_each_round(brownlow_client):
    body = brownlow_client.get("/api/brownlow/history", params={"season": 2026}).json()
    assert body["source"] == "backtest"
    heeney = next(p for p in body["players"] if p["name"] == "Isaac Heeney")
    assert heeney["points"] == [{"round": 1, "expected_total": 20.0, "p_win": 0.6},
                                {"round": 2, "expected_total": 21.0, "p_win": 0.7}]


def test_history_lists_a_player_once_under_his_latest_club(brownlow_client, test_url):
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:    # Heeney also appears for another club in an earlier round
            cur.execute("INSERT INTO brownlow_projections (season, round, source, player_id, team_id, votes_so_far, "
                        "expected_total, low, high, p_win, p_top3, ineligible, simulations, generated_at, "
                        "model_version) VALUES (2026, 0, 'backtest', 'p1', 2, 0, 5.0, 2, 8, 0.1, 0.2, false, 10000, "
                        "'2026-03-13 00:00+00', 'bt')")
    finally:
        conn.close()

    body = brownlow_client.get("/api/brownlow/history", params={"season": 2026}).json()

    heeney = [p for p in body["players"] if p["name"] == "Isaac Heeney"]
    assert len(heeney) == 1 and heeney[0]["team"] == "Sydney"
    assert [pt["round"] for pt in heeney[0]["points"]] == [0, 1, 2]


def test_preseason_has_no_sheet(brownlow_client):
    assert brownlow_client.get("/api/brownlow/sheet", params={"season": 2028}).status_code == 404
    assert brownlow_client.get("/api/brownlow", params={"season": 2028}).status_code == 404
