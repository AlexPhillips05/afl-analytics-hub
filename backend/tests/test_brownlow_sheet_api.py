"""/api/brownlow/sheet and /api/brownlow/games on a small 2030 season (on top of the conftest SEED).

2030, four home-and-away rounds. Sydney (A = Heeney, D = Mills) and Geelong (B = Stewart) play rounds 1-2; Sydney has
a bye in round 3; round 4 is unplayed. B misses round 2. Projections are stored after rounds 1, 2 and 3 (live, plus
stale backtest rows that must be ignored). The season is counted (Brownlow votes in) unless a test clears them.
"""
import psycopg2
import pytest

from app.brownlow import sheet_cells

SHEET = """
INSERT INTO players (id, given_name, surname) VALUES ('a', 'Isaac', 'Heeney'), ('b', 'Tom', 'Stewart'),
                                                     ('c', 'Liam', 'Duggan'), ('d', 'Errol', 'Mills'),
                                                     ('e', 'Max', 'Holmes');
INSERT INTO matches (id, afltables_game, season, round_number, round_code, is_final, date, venue_id, home_team_id,
                     away_team_id, home_goals, home_behinds, away_goals, away_behinds) VALUES
  ('m1', 101, 2030, 1, 'R1', false, '2030-03-20', 1, 1, 2, 12, 8, 10, 10),
  ('m2', 102, 2030, 1, 'R1', false, '2030-03-21', 2, 3, 4, 9, 9, 8, 8),
  ('m3', 103, 2030, 2, 'R2', false, '2030-03-27', 1, 1, 3, 15, 5, 7, 7),
  ('m4', 104, 2030, 2, 'R2', false, '2030-03-28', 1, 2, 4, 11, 11, 10, 10),
  ('m5', 105, 2030, 3, 'R3', false, '2030-04-03', 1, 2, 4, 13, 13, 6, 6);
INSERT INTO fixtures (id, season, round_number, round_name, is_final, start_time, time_confirmed, local_date,
                      home_team_id, away_team_id, venue_id, match_id) VALUES
  ('F1b', 2030, 1, 'Round 1', false, '2030-03-21 09:00+00', true, '2030-03-21', 3, 4, 2, 'm2'),
  ('F1a', 2030, 1, 'Round 1', false, '2030-03-20 08:30+00', true, '2030-03-20', 1, 2, 1, 'm1'),
  ('F2a', 2030, 2, 'Round 2', false, '2030-03-27 08:30+00', true, '2030-03-27', 1, 3, 1, 'm3'),
  ('F2b', 2030, 2, 'Round 2', false, '2030-03-28 08:30+00', true, '2030-03-28', 2, 4, 1, 'm4'),
  ('F3', 2030, 3, 'Round 3', false, '2030-04-03 08:30+00', true, '2030-04-03', 2, 4, 1, 'm5'),
  ('F4a', 2030, 4, 'Round 4', false, '2030-04-10 08:30+00', true, '2030-04-10', 1, 4, 1, NULL),
  ('F4b', 2030, 4, 'Round 4', false, '2030-04-11 08:30+00', true, '2030-04-11', 2, 3, 2, NULL),
  ('FQ', 2030, 5, 'Qualifying Final', true, '2030-04-20 08:30+00', true, '2030-04-20', 1, 2, 1, NULL);
INSERT INTO player_matches (match_id, player_id, team_id, coaches_votes, brownlow_votes) VALUES
  ('m1', 'a', 1, 10, 3), ('m1', 'd', 1, 4, 1), ('m1', 'b', 2, 6, 2),
  ('m2', 'c', 3, 8, 3),
  ('m3', 'a', 1, 5, 0), ('m3', 'd', 1, 9, 3), ('m3', 'c', 3, 0, 0),
  ('m4', 'e', 2, 10, 3),                                     -- B misses round 2
  ('m5', 'b', 2, 10, 3);
INSERT INTO brownlow_estimates (fixture_id, player_id, source, p3, p2, p1, expected_votes, model_version) VALUES
  ('F1a', 'a', 'live', 0.5, 0.3, 0.1, 2.0, 'v1'), ('F1a', 'd', 'live', 0.1, 0.1, 0.1, 0.6, 'v1'),
  ('F1a', 'b', 'live', 0.1, 0.1, 0.0, 0.5, 'v1'),
  ('F1b', 'c', 'live', 0.6, 0.2, 0.1, 2.3, 'v1'),
  ('F2a', 'a', 'live', 0.2, 0.2, 0.2, 1.0, 'v1'), ('F2a', 'd', 'live', 0.4, 0.3, 0.1, 1.9, 'v1'),
  ('F2a', 'c', 'live', 0.0, 0.0, 0.1, 0.1, 'v1'),
  ('F2b', 'e', 'live', 0.7, 0.2, 0.0, 2.5, 'v1'),
  ('F3', 'b', 'live', 0.6, 0.2, 0.1, 2.3, 'v1'),
  ('F1a', 'a', 'backtest', 0.0, 0.0, 0.0, 0.0, 'bt');
INSERT INTO brownlow_projections (season, round, source, player_id, team_id, votes_so_far, expected_total, low, high,
                                  p_win, p_top3, ineligible, simulations, generated_at, model_version) VALUES
  (2030, 1, 'live', 'a', 1, 2.0, 6.0, 3, 9, 0.5, 0.9, false, 10000, '2030-03-22 00:00+00', 'v1'),
  (2030, 1, 'live', 'b', 2, 0.5, 4.0, 1, 7, NULL, 0.5, true, 10000, '2030-03-22 00:00+00', 'v1'),
  (2030, 1, 'live', 'c', 3, 2.3, 5.0, 2, 8, 0.3, 0.7, false, 10000, '2030-03-22 00:00+00', 'v1'),
  (2030, 2, 'live', 'a', 1, 3.0, 7.0, 4, 10, 0.6, 0.9, false, 10000, '2030-03-29 00:00+00', 'v1'),
  (2030, 2, 'live', 'b', 2, 0.5, 6.5, 2, 9, NULL, 0.6, true, 10000, '2030-03-29 00:00+00', 'v1'),
  (2030, 2, 'live', 'c', 3, 2.4, 4.0, 2, 7, 0.2, 0.5, false, 10000, '2030-03-29 00:00+00', 'v1'),
  (2030, 3, 'live', 'a', 1, 3.0, 6.5, 4, 9, 0.5, 0.9, false, 10000, '2030-04-05 00:00+00', 'v1'),
  (2030, 3, 'live', 'b', 2, 2.8, 6.0, 3, 9, NULL, 0.7, true, 10000, '2030-04-05 00:00+00', 'v1'),
  (2030, 3, 'live', 'c', 3, 2.4, 3.5, 2, 6, 0.1, 0.4, false, 10000, '2030-04-05 00:00+00', 'v1'),
  (2030, 4, 'backtest', 'a', 1, 0.0, 99.0, 0, 99, 1.0, 1.0, false, 10000, '2030-04-12 00:00+00', 'bt');
"""


def _run(url: str, sql: str) -> None:
    conn = psycopg2.connect(url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute(sql)
    finally:
        conn.close()


@pytest.fixture
def sheet_client(client, test_url):
    _run(test_url, SHEET)
    return client


def _sheet(client, **params):
    return client.get("/api/brownlow/sheet", params={"season": 2030, **params})


def _cells(player):
    return [(c["round"], c["status"], c["expected_votes"], c["actual_votes"], c["fixture_id"]) for c in player["cells"]]


def test_sheet_after_round_two(sheet_client):
    body = _sheet(sheet_client, round=2).json()
    assert (body["season"], body["round"], body["source"], body["simulations"], body["counted"]) == (
        2030, 2, "live", 10000, True)
    assert body["rounds"] == [1, 2, 3, 4]
    a, b, c = body["players"]
    assert (a["name"], a["team"], a["votes_so_far"], a["expected_total"], a["actual_votes"]) == (
        "Isaac Heeney", "Sydney", 3.0, 7.0, 3)
    assert _cells(a) == [(1, "played", 2.0, 3, "F1a"), (2, "played", 1.0, 0, "F2a"), (3, "bye", None, None, None),
                         (4, "projected", pytest.approx((7.0 - 3.0) / 1), None, None)]
    assert a["win_trend"] == [{"round": 1, "p_win": 0.5}, {"round": 2, "p_win": 0.6}]
    # B's club Geelong plays rounds 3 and 4 after round 2; B missed round 2.
    assert _cells(b) == [(1, "played", 0.5, 2, "F1a"), (2, "dnp", None, None, None),
                         (3, "projected", pytest.approx(3.0), None, None),
                         (4, "projected", pytest.approx(3.0), None, None)]
    assert (b["ineligible"], b["win_trend"]) == (True, [{"round": 1, "p_win": None}, {"round": 2, "p_win": None}])
    assert c["team"] == "West Coast" and [x["status"] for x in c["cells"]] == ["played", "played", "bye", "projected"]


def test_sheet_defaults_to_latest_round_and_limits_players(sheet_client):
    body = _sheet(sheet_client, limit=2).json()
    assert body["round"] == 3 and body["source"] == "live"
    assert [p["name"] for p in body["players"]] == ["Isaac Heeney", "Tom Stewart"]
    b = body["players"][1]
    assert _cells(b)[2:] == [(3, "played", 2.3, 3, "F3"), (4, "projected", pytest.approx(6.0 - 2.8), None, None)]
    assert len(body["players"][0]["win_trend"]) == 3


def test_sheet_unknown_season_or_round(sheet_client):
    assert _sheet(sheet_client, round=4).status_code == 404     # only a (ignored) backtest row for round 4
    assert sheet_client.get("/api/brownlow/sheet", params={"season": 2019}).status_code == 404


def test_awaiting_cell_and_uncounted_season(sheet_client, test_url):
    _run(test_url, "DELETE FROM brownlow_estimates WHERE fixture_id = 'F2a' AND player_id = 'a';"
                   "UPDATE player_matches SET brownlow_votes = NULL;")
    body = _sheet(sheet_client, round=2).json()
    assert body["counted"] is False
    a = body["players"][0]
    assert a["actual_votes"] is None
    assert _cells(a)[:2] == [(1, "played", 2.0, None, "F1a"), (2, "awaiting", None, None, "F2a")]


def test_sheet_winners(sheet_client):
    # B (5 votes) tops the count but is flagged ineligible, so D (1 + 3 = 4) wins; even a sheet limited to one row
    # (A, who is not the winner) still names him.
    body = _sheet(sheet_client, limit=1).json()
    assert [p["player_id"] for p in body["players"]] == ["a"]
    assert body["winners"] == ["d"]


def test_sheet_winners_tie(sheet_client, test_url):
    _run(test_url, "UPDATE player_matches SET brownlow_votes = 1 WHERE match_id = 'm3' AND player_id = 'a';")
    assert sorted(_sheet(sheet_client).json()["winners"]) == ["a", "d"]


def test_sheet_winners_empty_until_counted(sheet_client, test_url):
    _run(test_url, "UPDATE player_matches SET brownlow_votes = NULL;")
    assert _sheet(sheet_client).json()["winners"] == []


def _games(client, **params):
    return client.get("/api/brownlow/games", params={"season": 2030, **params})


def test_games_of_a_played_round(sheet_client):
    body = _games(sheet_client, round=1, per_game=2).json()
    assert (body["season"], body["round"], body["source"], body["counted"]) == (2030, 1, "live", True)
    first, second = body["games"]
    assert (first["fixture_id"], first["home_team"], first["away_team"], first["home_score"], first["away_score"]) == (
        "F1a", "Sydney", "Geelong", 80, 70)
    assert [(p["name"], p["team"], p["expected_votes"], p["actual_votes"]) for p in first["players"]] == [
        ("Isaac Heeney", "Sydney", 2.0, 3), ("Errol Mills", "Sydney", 0.6, 1), ("Tom Stewart", "Geelong", 0.5, 2)]
    assert (first["players"][0]["p3"], first["players"][0]["p2"], first["players"][0]["p1"]) == (0.5, 0.3, 0.1)
    assert second["fixture_id"] == "F1b" and [p["name"] for p in second["players"]] == ["Liam Duggan"]


def test_games_add_polled_players_outside_the_top(sheet_client, test_url):
    # Stewart (3rd by expected votes) polled; with per_game=2 he is added last, flagged. Mills (2nd) is in the top.
    first = _games(sheet_client, round=1, per_game=2).json()["games"][0]
    assert [(p["name"], p["outside_top"]) for p in first["players"]] == [
        ("Isaac Heeney", False), ("Errol Mills", False), ("Tom Stewart", True)]
    # Extras go by votes then expected votes: Mills (1 vote) drops out of a top-1 and follows Stewart (2 votes).
    first = _games(sheet_client, round=1, per_game=1).json()["games"][0]
    assert [(p["name"], p["actual_votes"], p["outside_top"]) for p in first["players"]] == [
        ("Isaac Heeney", 3, False), ("Tom Stewart", 2, True), ("Errol Mills", 1, True)]
    # Nobody extra when everyone polled is within the top.
    first = _games(sheet_client, round=1, per_game=3).json()["games"][0]
    assert [p["outside_top"] for p in first["players"]] == [False, False, False]


def test_games_uncounted_has_no_extras(sheet_client, test_url):
    _run(test_url, "UPDATE player_matches SET brownlow_votes = NULL")
    first = _games(sheet_client, round=1, per_game=2).json()["games"][0]
    assert [(p["name"], p["outside_top"]) for p in first["players"]] == [
        ("Isaac Heeney", False), ("Errol Mills", False)]


def test_games_add_the_picked_player_outside_the_top(sheet_client, test_url):
    # A sheet cell's player always appears in his game: Mills (2nd by expected votes) follows a top-1, flagged.
    _run(test_url, "UPDATE player_matches SET brownlow_votes = NULL")
    first = _games(sheet_client, round=1, per_game=1, player="d").json()["games"][0]
    assert [(p["name"], p["outside_top"]) for p in first["players"]] == [("Isaac Heeney", False), ("Errol Mills", True)]
    # Only in his own game; a player already in the top (or not playing that round) adds nobody.
    games = _games(sheet_client, round=1, per_game=1, player="a").json()["games"]
    assert [[p["name"] for p in g["players"]] for g in games] == [["Isaac Heeney"], ["Liam Duggan"]]
    games = _games(sheet_client, round=1, per_game=1, player="e").json()["games"]
    assert [[p["name"] for p in g["players"]] for g in games] == [["Isaac Heeney"], ["Liam Duggan"]]


def test_games_picked_player_who_polled_is_listed_once(sheet_client):
    first = _games(sheet_client, round=1, per_game=1, player="b").json()["games"][0]
    assert [p["name"] for p in first["players"]] == ["Isaac Heeney", "Tom Stewart", "Errol Mills"]


def test_games_default_per_game_and_uncounted(sheet_client, test_url):
    _run(test_url, "UPDATE player_matches SET brownlow_votes = NULL")
    body = _games(sheet_client, round=1).json()
    assert body["counted"] is False
    assert [p["actual_votes"] for p in body["games"][0]["players"]] == [None, None, None]


PREDICTIONS = """
INSERT INTO predictions (fixture_id, source, model_version, home_elo, away_elo, home_vai, away_vai, tip_team_id,
                         home_win_prob, pred_home_margin, predicted_at) VALUES
  ('F1a', 'live', 'v1', 1550, 1500, 20, 0, 1, 0.62, 8.0, '2030-03-19 00:00+00'),
  ('F1a', 'backtest', 'bt', 1550, 1500, 20, 0, 1, 0.58, 6.0, '2030-03-19 00:00+00'),
  ('F1b', 'backtest', 'bt', 1500, 1520, 20, 0, 4, 0.45, -3.0, '2030-03-20 00:00+00');
"""


def test_games_carry_the_stored_tip(sheet_client, test_url):
    # The estimates' source (live) first, else the other source's tip, else null.
    _run(test_url, PREDICTIONS)
    body = _games(sheet_client, round=1).json()
    assert [(g["fixture_id"], g["home_win_prob"]) for g in body["games"]] == [("F1a", 0.62), ("F1b", 0.45)]
    assert [g["home_win_prob"] for g in _games(sheet_client, round=4).json()["games"]] == [None, None]


def test_games_of_an_unplayed_round_and_missing_round(sheet_client):
    body = _games(sheet_client, round=4).json()
    assert [(g["fixture_id"], g["home_score"], g["away_score"], g["players"]) for g in body["games"]] == [
        ("F4a", None, None, []), ("F4b", None, None, [])]
    assert _games(sheet_client, round=9).status_code == 404
    assert sheet_client.get("/api/brownlow/games", params={"season": 2019, "round": 1}).status_code == 404


def test_sheet_cells_spreads_over_remaining_club_games():
    # Pure shaping: two games in round 5 count twice; rounds without a club game are byes.
    cells = sheet_cells(rounds=[1, 4, 5, 6], as_of=1, club_games={1: 1, 4: 1, 5: 2}, player_games={},
                        votes_so_far=1.0, expected_total=5.0, counted=False)
    assert [(c["round"], c["status"], c["expected_votes"]) for c in cells] == [
        (1, "dnp", None), (4, "projected", pytest.approx(4 / 3)), (5, "projected", pytest.approx(8 / 3)),
        (6, "bye", None)]
