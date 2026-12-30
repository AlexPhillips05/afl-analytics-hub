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
UPDATE fantasy_season_projections SET p_avg_100 = 0.81 WHERE player_id = 'p1' AND after_round = -1;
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
INSERT INTO player_matches (match_id, player_id, team_id, fantasy_points) VALUES ('afltables-3', 'p1', 1, 120),
  ('afltables-1', 'p2', 2, 100), ('afltables-2', 'p2', 1, 115);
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
    # last season (2026, home-and-away only, any club): p2 100 and 115; p1's 2027 game doesn't count; p3 no games
    assert p["p2"]["last_season_avg"] == 107.5 and p["p2"]["last_season_games"] == 2
    assert p["p1"]["p_avg_100"] == 0.81 and p["p3"]["p_avg_100"] is None
    assert p["p1"]["last_season_avg"] is None and p["p3"]["last_season_games"] == 0
    after = fantasy_client.get("/api/fantasy/players?season=2027").json()          # latest round by default
    assert after["round"] == 1 and after["players"][0]["positions"] == ["MID", "FWD"]


def test_players_sorts_filters_and_validation(fantasy_client):
    vorp = fantasy_client.get("/api/fantasy/players?season=2027&round=-1&sort=vorp&league_size=6").json()
    assert [x["rank"] for x in vorp["players"]] == [1, 2, 3] and "vorp" in vorp["players"][0]
    mids = fantasy_client.get("/api/fantasy/players?season=2027&round=-1&position=MID").json()
    assert [x["player_id"] for x in mids["players"]] == ["p1"]
    assert vorp["settings"]["flex"] == 0
    flex = fantasy_client.get("/api/fantasy/players?season=2027&round=-1&flex=2").json()
    assert flex["settings"]["flex"] == 2
    for bad in ("league_size=7", "def=7", "ruc=3", "mid=-1", "bench=9", "sort=price", "flex=5", "flex=-1"):
        assert fantasy_client.get(f"/api/fantasy/players?season=2027&{bad}").status_code == 422
    assert fantasy_client.get("/api/fantasy/players?season=2030").status_code == 404


def test_player_and_round(fantasy_client):
    body = fantasy_client.get("/api/fantasy/player?season=2027&player_id=p1").json()
    assert [r["round"] for r in body["rounds"]] == [2, 3] and body["rounds"][0]["bye"] is True
    assert [h["after_round"] for h in body["history"]] == [-1, 1] and body["games"][0]["fantasy_points"] == 120
    # Home or away: none for a bye; round 3's opponent (club 2) is F27-2's home club, so he is away; game 1 at home.
    assert [r["home"] for r in body["rounds"]] == [None, False] and body["games"][0]["home"] is True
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
    assert (fx["home"], fx["away"], fx["home_win_prob"], fx["pred_home_margin"]) == ("West Coast", "Geelong", 0.55, 2)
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
    rnd = fantasy_client.get("/api/fantasy/round?season=2027&round=1").json()
    games = {g["player_id"]: g for g in rnd["games"]}
    assert games["p1"]["team"] == "Sydney" and games["p2"]["team"] == "Geelong"
    scores = {f["fixture_id"]: (f["home_score"], f["away_score"]) for f in rnd["fixtures"]}
    assert scores == {"F27-1a": (70, 70), "F27-1b": (None, None)}       # played (a draw); not yet played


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
    assert nxt["home"] is False                                  # F27-3: West Coast (3) at home to his club (1)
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


def test_backtest_next_game_is_his_first_game_after_the_round(fantasy_client, test_url):
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("""
                INSERT INTO fantasy_season_projections (season, after_round, source, player_id, team_id, games_so_far,
                  avg_so_far, expected_games_remaining, expected_rest_avg, expected_season_avg, expected_season_total,
                  season_avg_p10, season_avg_p90, season_total_p10, season_total_p90, chance_next, remaining_rounds,
                  simulations, model_version) VALUES
                  (2026, 1, 'backtest', 'p1', 1, 1, 100, 21, 104, 104, 2280, 90, 118, 1800, 2700, 0.95, 23, 2000, 'v');
                INSERT INTO fantasy_estimates (fixture_id, player_id, source, status, position, expected_tog, kicks,
                  handballs, marks, tackles, frees_for, frees_against, hitouts, goals, behinds, expected_score, p10,
                  p50, p90, model_version) VALUES
                  ('F26-2', 'p1', 'backtest', 'bench', 'INT', 75, 5, 6, 3, 3, 1, 1, 0, 0.5, 0.4, 98.0, 70, 97, 126,
                   'v');
                INSERT INTO player_matches (match_id, player_id, team_id, fantasy_points) VALUES
                  ('afltables-2', 'p1', 1, 131);
            """)
    finally:
        conn.close()
    nxt = fantasy_client.get("/api/fantasy/player?season=2026&player_id=p1&round=1").json()["next_game"]
    # F26-2: West Coast (3) at home to his club (1); round 2; he scored 131.
    assert nxt["fixture_id"] == "F26-2" and nxt["round"] == 2 and nxt["actual_score"] == 131
    assert nxt["opponent"] == "West Coast" and nxt["home"] is False and nxt["status"] == "bench"
    assert nxt["expected_score"] == 98.0
    assert fantasy_client.get("/api/fantasy/player?season=2026&player_id=p1&round=2").json()["next_game"] is None
    assert fantasy_client.get("/api/fantasy/player?season=2026&player_id=p1").json()["next_game"] is None


def test_injuries_on_the_board_and_the_panel(fantasy_client, test_url):
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            # 2027 live: a fresh list (p2) and an older, stale one (p1); 2026 backtest: the list before round 2.
            cur.execute("""
                INSERT INTO injury_reports (season, updated_date, player_id, team_id, injury, estimated_return, kind,
                                            weeks_lo, weeks_hi, source) VALUES
                  (2027, CURRENT_DATE - 20, 'p1', 1, 'Knee', 'Season', 'season', NULL, NULL, 'live'),
                  (2027, CURRENT_DATE - 2, 'p2', 2, 'Hamstring', '2-3 weeks', 'weeks', 2, 3, 'live'),
                  (2026, '2026-03-20', 'p1', 1, 'Ankle', 'Test', 'test', NULL, NULL, 'wayback:1');
                INSERT INTO fantasy_season_projections (season, after_round, source, player_id, team_id, games_so_far,
                  avg_so_far, expected_games_remaining, expected_rest_avg, expected_season_avg, expected_season_total,
                  season_avg_p10, season_avg_p90, season_total_p10, season_total_p90, chance_next, remaining_rounds,
                  simulations, model_version) VALUES
                  (2026, 1, 'backtest', 'p1', 1, 1, 100, 21, 104, 104, 2280, 90, 118, 1800, 2700, 0.95, 23, 2000, 'v');
            """)
    finally:
        conn.close()
    board = {p["player_id"]: p for p in fantasy_client.get("/api/fantasy/players?season=2027&round=-1").json()["players"]}
    assert board["p2"]["injury"]["injury"] == "Hamstring" and board["p2"]["injury"]["estimated_return"] == "2-3 weeks"
    assert board["p1"]["injury"] is None                             # only the latest list counts (and p1's is old)
    panel = fantasy_client.get("/api/fantasy/player?season=2027&player_id=p2").json()
    assert panel["injury"]["kind"] == "weeks"
    # Backtest 2026 after round 1: round 2 starts 2026-03-26, so the 20 March list is in force.
    back = fantasy_client.get("/api/fantasy/players?season=2026&round=1").json()["players"]
    assert back[0]["injury"]["injury"] == "Ankle"


def test_vorp_basis_per_game(fantasy_client):
    # Per game: PPR is the rest-of-season average (missed games ignored), so VORP = rest_avg here (all rostered).
    url = "/api/fantasy/players?season=2027&round=-1&sort=vorp&basis=game"
    body = fantasy_client.get(url).json()
    p = {x["player_id"]: x for x in body["players"]}
    assert p["p1"]["vorp"] == pytest.approx(110)
    assert p["p2"]["vorp"] == pytest.approx(105)
    assert p["p3"]["vorp"] == pytest.approx(95)
    assert body["settings"]["basis"] == "game"
    assert fantasy_client.get("/api/fantasy/players?season=2027").json()["settings"]["basis"] == "round"
    assert fantasy_client.get("/api/fantasy/players?season=2027&basis=week").status_code == 422


def test_positions_can_be_zero_with_flex(fantasy_client):
    # A flex-only league: no positional starters, one FLEX each. Everyone fills FLEX or bench; still valid.
    url = "/api/fantasy/players?season=2027&round=-1&def=0&mid=0&ruc=0&fwd=0&flex=1&sort=vorp"
    body = fantasy_client.get(url).json()
    assert body["settings"]["def"] == 0 and body["settings"]["flex"] == 1
    assert len(body["players"]) == 3


def test_players_adp_empty(fantasy_client):
    body = fantasy_client.get("/api/fantasy/players?season=2027&round=-1").json()
    assert all(p["adp"] == {"afl": None, "keeper": None, "slyder": None} for p in body["players"])


def test_players_adp_latest_snapshot_per_platform(fantasy_client, test_url):
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("""
                INSERT INTO fantasy_adp (season, platform, player_id, adp, as_of) VALUES
                  (2027, 'afl', 'p1', 3.0, '2027-02-01'), (2027, 'afl', 'p1', 2.5, '2027-02-08'),
                  (2027, 'afl', 'p2', 9.0, '2027-02-01'),
                  (2027, 'keeper', 'p2', 4.0, '2027-02-08'),
                  (2026, 'afl', 'p3', 1.0, '2026-02-08')
            """)
    finally:
        conn.close()
    p = {x["player_id"]: x for x in
         fantasy_client.get("/api/fantasy/players?season=2027&round=-1").json()["players"]}
    # afl's latest snapshot is 2027-02-08: only p1 is in it, so p2's older 9.0 isn't served.
    assert p["p1"]["adp"] == {"afl": 2.5, "keeper": None, "slyder": None}
    assert p["p2"]["adp"] == {"afl": None, "keeper": 4.0, "slyder": None}
    assert p["p3"]["adp"] == {"afl": None, "keeper": None, "slyder": None}      # 2026 doesn't leak into 2027


def test_players_market_rank_blends_the_latest_lists(fantasy_client, test_url):
    url = "/api/fantasy/players?season=2027&round=-1"
    rank = lambda u=url: {p["player_id"]: p["market_rank"] for p in fantasy_client.get(u).json()["players"]}
    assert rank() == {"p1": 1, "p2": 2, "p3": 3}                 # no lists: our projected average
    _run(test_url, """
        INSERT INTO fantasy_market_ranks (season, source, as_of, player_id, rank) VALUES
          (2027, 'source2', '2026-12-22', 'p3', 1), (2027, 'source2', '2026-12-22', 'p2', 2),
          (2027, 'source2', '2026-12-01', 'p1', 1),
          (2027, 'source1', '2026-12-29', 'p3', 1),
          (2026, 'source1', '2027-01-05', 'p1', 1)
    """)
    # Ours 1, 2, 3; source2 (its latest list only) p3 1, p2 2, p1 left out so 3; source1 p3 1, the others 2:
    # outside averages p1 2.5, p2 2, p3 1; ours only nudges them.
    assert rank() == {"p3": 1, "p2": 2, "p1": 3}
    assert rank(url + "&position=MID") == {"p1": 3}              # a filter keeps the overall place
    assert "source1" not in fantasy_client.get(url).text          # no source's own figures


def test_round_fixtures_carry_their_weather(fantasy_client, test_url):
    rnd = fantasy_client.get("/api/fantasy/round?season=2027&round=1").json()
    assert rnd["fixtures"][0]["weather"] is None                  # no weather row: roofed ground or no data
    _run(test_url, "INSERT INTO fixture_weather (fixture_id, kind, rain_mm, wind_kmh) VALUES ('F27-1b', 'forecast', 12.4, 31)")
    rnd = fantasy_client.get("/api/fantasy/round?season=2027&round=1").json()
    assert rnd["fixtures"][0]["weather"] == {"kind": "forecast", "rain_mm": pytest.approx(12.4),
                                             "wind_kmh": pytest.approx(31.0)}


def test_round_estimates_carry_the_wet_adjusted_score_and_order_by_it(fantasy_client, test_url):
    _run(test_url, """
        DELETE FROM club_lists WHERE player_id = 'p1';
        INSERT INTO fantasy_estimates (fixture_id, player_id, source, status, position, expected_tog, kicks, handballs,
          marks, tackles, frees_for, frees_against, hitouts, goals, behinds, expected_score, p10, p50, p90,
          model_version) VALUES
          ('F27-1a', 'p1', 'live', 'selected', 'MID', 85, 5, 6, 3, 3, 1, 1, 0, 0.5, 0.4, 99.0, 70, 99, 125, 'v');
    """)
    rnd = fantasy_client.get("/api/fantasy/round?season=2027&round=1").json()
    assert [(g["player_id"], g["wet_expected_score"]) for g in rnd["games"]] == [("p2", None), ("p1", None)]
    _run(test_url, "UPDATE fantasy_estimates SET wet_expected_score = 104.5 WHERE player_id = 'p1'")
    rnd = fantasy_client.get("/api/fantasy/round?season=2027&round=1").json()
    # p1's wet-adjusted 104.5 now outranks p2's 101: the round is ordered by the score shown
    assert [(g["player_id"], g["expected_score"], g["wet_expected_score"]) for g in rnd["games"]] == [
        ("p1", 99.0, 104.5), ("p2", 101.0, None)]


def test_round_form_is_what_he_scored_before_the_game(fantasy_client, test_url):
    # p2 plays F27-1b (2027-03-18) for Geelong at West Coast, Perth Stadium. Finals, that day's and later games don't count.
    _run(test_url, """
        DELETE FROM player_matches WHERE player_id = 'p2';
        INSERT INTO matches (id, afltables_game, season, round_number, round_code, is_final, date, venue_id,
                             home_team_id, away_team_id, home_goals, home_behinds, away_goals, away_behinds) VALUES
          ('m1', 101, 2024, 1, 'R1', false, '2024-03-20', 2, 3, 2, 1, 1, 1, 1), ('m2', 102, 2025, 1, 'R1', false, '2025-03-20', 1, 2, 3, 1, 1, 1, 1),
          ('m3', 103, 2025, 2, 'R2', false, '2025-03-27', 2, 4, 2, 1, 1, 1, 1), ('m4', 104, 2025, 25, 'QF', true, '2025-09-06', 2, 3, 2, 1, 1, 1, 1),
          ('m5', 105, 2025, 3, 'R3', false, '2025-04-03', 1, 1, 2, 1, 1, 1, 1), ('m6', 106, 2025, 4, 'R4', false, '2025-04-10', 1, 1, 2, 1, 1, 1, 1),
          ('m7', 107, 2025, 5, 'R5', false, '2025-04-17', 1, 1, 2, 1, 1, 1, 1), ('m8', 108, 2027, 1, 'R1', false, '2027-03-18', 2, 3, 2, 1, 1, 1, 1);
        INSERT INTO player_matches (match_id, player_id, team_id, fantasy_points) VALUES
          ('m1', 'p2', 3, 70), ('m2', 'p2', 2, 81), ('m3', 'p2', 2, 92), ('m4', 'p2', 2, 1), ('m5', 'p2', 2, 103),
          ('m6', 'p2', 2, NULL), ('m7', 'p2', 2, 104), ('m8', 'p2', 2, 2);
    """)
    game = fantasy_client.get("/api/fantasy/round?season=2027&round=1").json()["games"][0]
    assert game["player_id"] == "p2" and game["form"] == {
        "last": [104, 103, 92, 81, 70],
        "opponent": [[2025, 81]],                     # m1 was for West Coast, against Geelong
        "venue": [[2025, 92], [2024, 70]], "this_season": None, "last_season": None}


def test_round_form_is_empty_for_a_player_with_no_games(fantasy_client, test_url):
    _run(test_url, "DELETE FROM player_matches WHERE player_id = 'p2'")
    game = fantasy_client.get("/api/fantasy/round?season=2027&round=1").json()["games"][0]
    assert game["form"] == {"last": [], "opponent": [], "venue": [], "this_season": None, "last_season": None}


def test_round_form_season_averages_are_before_the_game(fantasy_client, test_url):
    # 2026: p2 scored 100 and 115 (the seed). F27-2 is 2027's round 2, after p2's game of 2027-03-17.
    _run(test_url, """
        DELETE FROM player_matches WHERE player_id = 'p2' AND match_id = 'afltables-3';
        INSERT INTO player_matches (match_id, player_id, team_id, fantasy_points) VALUES ('afltables-3', 'p2', 4, 80);
    """)
    form = fantasy_client.get("/api/fantasy/round?season=2027&round=1").json()["games"][0]["form"]
    assert form["this_season"] == [80, 1] and form["last_season"] == [107.5, 2]


def test_round_match_ups_are_last_seasons_for_round_1_then_this_seasons(fantasy_client, test_url):
    body = fantasy_client.get("/api/fantasy/round?season=2027&round=1").json()
    assert (body["dvp_season"], body["dvp_rounds"]) == (2026, None)
    assert body["games"][0]["dvp"] is None      # too few games to compare with
    _run(test_url, """
        INSERT INTO fantasy_estimates (fixture_id, player_id, source, status, position, expected_tog, kicks, handballs,
          marks, tackles, frees_for, frees_against, hitouts, goals, behinds, expected_score, p10, p50, p90,
          model_version) VALUES
          ('F27-2', 'p2', 'live', 'selected', 'MID', 85, 5, 6, 3, 3, 1, 1, 0, 0.5, 0.4, 99.0, 70, 99, 125, 'v');
    """)
    body = fantasy_client.get("/api/fantasy/round?season=2027&round=2").json()
    assert (body["dvp_season"], body["dvp_rounds"]) == (2027, 1)
    _run(test_url, "DELETE FROM matches WHERE season = 2027")
    body = fantasy_client.get("/api/fantasy/round?season=2027&round=2").json()
    assert (body["dvp_season"], body["dvp_rounds"]) == (2026, None)      # nothing played yet
