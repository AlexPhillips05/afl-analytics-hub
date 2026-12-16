import psycopg2
import pytest

# 2027 live: pre-season (-1) and after round 1; positions: p1 MID then MID/FWD from round 2; p2 RUC; p3 fallback DEF.
FANTASY = """
INSERT INTO players (id, given_name, surname) VALUES ('p1', 'Errol', 'Gulden'), ('p2', 'Max', 'Gawn'),
                                                     ('p3', 'Harry', 'Sheezel');
INSERT INTO fantasy_season_projections (season, after_round, source, player_id, team_id, games_so_far, avg_so_far,
  expected_games_remaining, expected_rest_avg, expected_season_avg, expected_season_total, season_avg_p10,
  season_avg_p90, season_total_p10, season_total_p90, chance_next, remaining_rounds, simulations, model_version) VALUES
  (2027, -1, 'live', 'p1', 1, 0, NULL, 22, 110, 110, 2420, 95, 122, 1900, 2800, 0.95, 24, 2000, 'v'),
  (2027, -1, 'live', 'p2', 2, 0, NULL, 20, 105, 105, 2100, 90, 118, 1600, 2500, 0.9, 24, 2000, 'v'),
  (2027, -1, 'live', 'p3', 1, 0, NULL, 21, 95, 95, 1995, 82, 108, 1500, 2400, 0.9, 24, 2000, 'v'),
  (2027, 1, 'live', 'p1', 1, 1, 120, 21, 108, 108.6, 2388, 95, 121, 1900, 2800, 0.95, 23, 2000, 'v');
INSERT INTO fantasy_positions (season, from_round, player_id, positions, fallback) VALUES
  (2027, 1, 'p1', '{MID}', false), (2027, 2, 'p1', '{MID,FWD}', false), (2027, 1, 'p2', '{RUC}', false),
  (2027, 1, 'p3', '{DEF}', true);
INSERT INTO fantasy_benchmarks (season, round, player_id, proj_avg, status) VALUES
  (2027, 1, 'p1', 112.0, 'playing'), (2027, 1, 'p2', 101.0, 'injured');
INSERT INTO fantasy_round_projections (season, round, player_id, team_id, fixture_id, opponent_id, chance_of_playing,
  expected_score, score_sd) VALUES
  (2027, 2, 'p1', 1, NULL, NULL, 0, NULL, NULL), (2027, 3, 'p1', 1, 'F27-2', 2, 0.9, 107.0, 24.0);
INSERT INTO fantasy_estimates (fixture_id, player_id, source, status, position, expected_tog, kicks, handballs, marks,
  tackles, frees_for, frees_against, hitouts, goals, behinds, expected_score, p10, p50, p90, model_version) VALUES
  ('F27-1b', 'p2', 'live', 'selected', 'RK', 85, 5, 6, 3, 3, 1, 1, 30, 0.5, 0.4, 101.0, 75, 100, 128, 'v');
INSERT INTO player_matches (match_id, player_id, team_id, fantasy_points) VALUES ('afltables-3', 'p1', 1, 120);
INSERT INTO club_lists (season, team_id, player_id) VALUES (2027, 1, 'p1'), (2027, 2, 'p2');
"""


@pytest.fixture
def fantasy_client(client, test_url):
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute(FANTASY)
    finally:
        conn.close()
    return client


def test_seasons(fantasy_client):
    assert fantasy_client.get("/api/fantasy/seasons").json() == [
        {"season": 2027, "source": "live", "rounds": [-1, 1]}]


def test_players_default_sort_positions_and_benchmark(fantasy_client):
    body = fantasy_client.get("/api/fantasy/players?season=2027&round=-1").json()
    assert body["round"] == -1 and body["settings"]["league_size"] == 10
    assert [p["player_id"] for p in body["players"]] == ["p1", "p2", "p3"]           # by expected season average
    p = {x["player_id"]: x for x in body["players"]}
    assert p["p1"]["positions"] == ["MID"] and p["p3"]["position_fallback"] is True
    assert p["p2"]["af_status"] == "injured" and p["p1"]["af_proj_avg"] == 112.0
    after = fantasy_client.get("/api/fantasy/players?season=2027").json()          # latest round by default
    assert after["round"] == 1 and after["players"][0]["positions"] == ["MID", "FWD"]


def test_players_sorts_filters_and_validation(fantasy_client):
    vorp = fantasy_client.get("/api/fantasy/players?season=2027&round=-1&sort=vorp&league_size=6").json()
    assert [x["rank"] for x in vorp["players"]] == [1, 2, 3] and "vorp" in vorp["players"][0]
    mids = fantasy_client.get("/api/fantasy/players?season=2027&round=-1&position=MID").json()
    assert [x["player_id"] for x in mids["players"]] == ["p1"]
    for bad in ("league_size=7", "def=7", "ruc=0", "bench=9", "sort=price"):
        assert fantasy_client.get(f"/api/fantasy/players?season=2027&{bad}").status_code == 422
    assert fantasy_client.get("/api/fantasy/players?season=2030").status_code == 404


def test_player_and_round(fantasy_client):
    body = fantasy_client.get("/api/fantasy/player?season=2027&player_id=p1").json()
    assert [r["round"] for r in body["rounds"]] == [2, 3] and body["rounds"][0]["bye"] is True
    assert [h["after_round"] for h in body["history"]] == [-1, 1] and body["games"][0]["fantasy_points"] == 120
    rnd = fantasy_client.get("/api/fantasy/round?season=2027&round=1").json()
    assert rnd["games"][0]["player_id"] == "p2" and rnd["games"][0]["p90"] == 128


def test_settings_echo_def(fantasy_client):
    assert fantasy_client.get("/api/fantasy/players?season=2027").json()["settings"]["def"] == 2
    assert fantasy_client.get("/api/fantasy/players?season=2027&def=3").json()["settings"]["def"] == 3


def test_vorp_values_and_position_filter(fantasy_client):
    # Pre-season (after_round -1): 24 remaining rounds; defaults league 10, DEF 2, MID 3, RUC 1, FWD 2, bench 4.
    # PPR = rest_avg * games_remaining / remaining_rounds:
    #   p1 = 110 * 22 / 24 = 100.8333; p2 = 105 * 20 / 24 = 87.5; p3 = 95 * 21 / 24 = 83.125.
    # Positions in force for round 0 are each player's earliest entry: p1 MID, p2 RUC, p3 DEF.
    # Three players never fill 10 x slots, so all are rostered, nobody is left over, replacement = 0 at every
    # position, and VORP = PPR.
    url = "/api/fantasy/players?season=2027&round=-1&sort=vorp"
    p = {x["player_id"]: x for x in fantasy_client.get(url).json()["players"]}
    assert p["p1"]["vorp"] == pytest.approx(100.8333, abs=1e-3)
    assert p["p2"]["vorp"] == pytest.approx(87.5)
    assert p["p3"]["vorp"] == pytest.approx(83.125)
    assert [p[k]["rank"] for k in ("p1", "p2", "p3")] == [1, 2, 3]
    assert p["p3"]["vorp_position"] == "DEF"
    defs = fantasy_client.get(url + "&position=DEF").json()["players"]
    assert [x["player_id"] for x in defs] == ["p3"] and defs[0]["rank"] == 1
    assert defs[0]["vorp"] == pytest.approx(p["p3"]["vorp"])


def test_backtest_only_season_listed_and_served(fantasy_client, test_url):
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("""
                INSERT INTO fantasy_season_projections (season, after_round, source, player_id, team_id, games_so_far,
                  avg_so_far, expected_games_remaining, expected_rest_avg, expected_season_avg, expected_season_total,
                  season_avg_p10, season_avg_p90, season_total_p10, season_total_p90, chance_next, remaining_rounds,
                  simulations, model_version) VALUES
                  (2026, 3, 'backtest', 'p1', 1, 3, 100, 19, 100, 100, 2200, 90, 110, 1800, 2500, 0.9, 21, 2000, 'v')
            """)
    finally:
        conn.close()
    seasons = {s["season"]: s for s in fantasy_client.get("/api/fantasy/seasons").json()}
    assert seasons[2026]["source"] == "backtest" and seasons[2027]["source"] == "live"
    body = fantasy_client.get("/api/fantasy/players?season=2026").json()
    assert body["source"] == "backtest" and body["round"] == 3
    assert [x["player_id"] for x in body["players"]] == ["p1"]


def test_unknown_player_is_404(fantasy_client):
    assert fantasy_client.get("/api/fantasy/player?season=2027&player_id=nope").status_code == 404


def test_position_validation(fantasy_client):
    url = "/api/fantasy/players?season=2027&round=-1"
    assert fantasy_client.get(url + "&position=GK").status_code == 422
    lower = fantasy_client.get(url + "&position=mid")
    assert lower.status_code == 200 and [x["player_id"] for x in lower.json()["players"]] == ["p1"]


def test_round_fixtures_and_estimate_team(fantasy_client):
    rnd = fantasy_client.get("/api/fantasy/round?season=2027&round=1").json()
    assert [f["fixture_id"] for f in rnd["fixtures"]] == ["F27-1b"]
    fx = rnd["fixtures"][0]
    assert (fx["home"], fx["away"], fx["home_win_prob"]) == ("West Coast", "Geelong", 0.55)
    assert fx["start_time"].startswith("2027-03-18T09:10") and fx["venue"] == "Perth Stadium"
    assert rnd["games"][0]["team"] == "Geelong"


def _run(test_url, sql):
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute(sql)
    finally:
        conn.close()


def test_round_team_falls_back_to_player_matches(fantasy_client, test_url):
    # F27-1a is linked to played match afltables-3 (p1 played for Sydney); p1 has no club list row.
    _run(test_url, """
        DELETE FROM club_lists WHERE player_id = 'p1';
        INSERT INTO fantasy_estimates (fixture_id, player_id, source, status, position, expected_tog, kicks, handballs,
          marks, tackles, frees_for, frees_against, hitouts, goals, behinds, expected_score, p10, p50, p90,
          model_version) VALUES
          ('F27-1a', 'p1', 'live', 'selected', 'MID', 85, 5, 6, 3, 3, 1, 1, 0, 0.5, 0.4, 50.0, 40, 50, 60, 'v');
    """)
    games = {g["player_id"]: g for g in fantasy_client.get("/api/fantasy/round?season=2027&round=1").json()["games"]}
    assert games["p1"]["team"] == "Sydney" and games["p2"]["team"] == "Geelong"


def test_round_player_on_two_lists_appears_once_with_fixture_club(fantasy_client, test_url):
    _run(test_url, "INSERT INTO club_lists (season, team_id, player_id) VALUES (2027, 4, 'p2'), (2027, 1, 'p2')")
    games = fantasy_client.get("/api/fantasy/round?season=2027&round=1").json()["games"]
    assert [(g["player_id"], g["team"]) for g in games] == [("p2", "Geelong")]


def test_player_opponents_and_next_game(fantasy_client, test_url):
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("""
                INSERT INTO fixtures (id, season, round_number, round_name, is_final, start_time, time_confirmed,
                                      local_date, home_team_id, away_team_id) VALUES
                  ('F27-3', 2027, 3, 'Round 3', false, '2027-04-01 09:00+00', true, '2027-04-01', 3, 1);
                INSERT INTO fantasy_estimates (fixture_id, player_id, source, status, position, expected_tog, kicks,
                  handballs, marks, tackles, frees_for, frees_against, hitouts, goals, behinds, expected_score, p10,
                  p50, p90, model_version) VALUES
                  ('F27-3', 'p1', 'live', 'selected', 'MID', 85, 5, 6, 3, 3, 1, 1, 0, 0.5, 0.4, 110.0, 80, 109, 140,
                   'v');
            """)
    finally:
        conn.close()
    body = fantasy_client.get("/api/fantasy/player?season=2027&player_id=p1").json()
    assert body["games"][0]["opponent"] == "Footscray"
    nxt = body["next_game"]
    assert nxt["opponent"] == "West Coast" and nxt["start_time"].startswith("2027-04-01T09:00")
    assert nxt["expected_tog"] == 85 and nxt["expected_score"] == 110.0 and nxt["p90"] == 140


def test_next_game_opponent_uses_fixture_club_when_listed_twice(fantasy_client, test_url):
    _run(test_url, """
        INSERT INTO club_lists (season, team_id, player_id) VALUES (2027, 2, 'p1');
        INSERT INTO fantasy_estimates (fixture_id, player_id, source, status, position, expected_tog, kicks, handballs,
          marks, tackles, frees_for, frees_against, hitouts, goals, behinds, expected_score, p10, p50, p90,
          model_version) VALUES
          ('F27-2', 'p1', 'live', 'selected', 'MID', 85, 5, 6, 3, 3, 1, 1, 0, 0.5, 0.4, 110.0, 80, 109, 140, 'v');
    """)
    nxt = fantasy_client.get("/api/fantasy/player?season=2027&player_id=p1").json()["next_game"]
    assert nxt["fixture_id"] == "F27-2" and nxt["opponent"] == "West Coast"   # listed at Sydney and Geelong
