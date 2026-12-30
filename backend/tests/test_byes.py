from datetime import date

import psycopg2

from app.byes import ByeGame, build_byes
from tests.test_fantasy_api import fantasy_client  # noqa: F401  (fixture)


def g(round_, home, away, day=1):
    return ByeGame(round_, date(2025, 3, day), home, away)


def test_byes_leave_out_the_opening_round_and_note_doubles():
    games = [g(0, "A", "B"), g(1, "A", "B", 8), g(1, "C", "D", 10), g(2, "A", "C", 15), g(3, "A", "B", 20),
             g(3, "C", "D", 21), g(3, "B", "D", 25)]
    players = [{"team": "D", "name": "x"}, {"team": "A", "name": "y"}]
    out = build_byes(games, players)
    [bye] = out["rounds"]                                   # C and D missing the Opening Round isn't a bye
    assert bye["round"] == 2 and bye["clubs"] == ["B", "D"] and [p["name"] for p in bye["players"]] == ["x"]
    assert out["clubs"][0] == {"team": "A", "byes": []} and out["clubs"][1] == {"team": "B", "byes": [2]}
    assert out["opening_round"] == ["A", "B"]
    assert out["doubles"] == [{"round": 3, "clubs": ["B", "D"]}]


def test_byes_api_uses_the_latest_projection(fantasy_client):  # noqa: F811
    body = fantasy_client.get("/api/fantasy/byes").json()
    assert body["season"] == 2027 and body["round"] == 1 and body["opening_round"] == []
    [bye] = body["rounds"]
    assert bye["round"] == 2 and bye["clubs"] == ["Footscray", "Sydney"] and bye["first_date"] == "2027-03-25"
    assert bye["players"] == [{"rank": 1, "player_id": "p1", "name": "Errol Gulden", "team": "Sydney",
                               "positions": ["MID", "FWD"], "avg": 108.6}]
    assert fantasy_client.get("/api/fantasy/byes?season=2015").status_code == 404


def test_an_earlier_season_uses_its_pre_season_projection(fantasy_client, test_url):  # noqa: F811
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            for after, avg in ((-1, 90), (1, 120)):
                cur.execute("""
                    INSERT INTO fantasy_season_projections (season, after_round, source, player_id, team_id, games_so_far,
                      avg_so_far, expected_games_remaining, expected_rest_avg, expected_season_avg, expected_season_total,
                      season_avg_p10, season_avg_p90, season_total_p10, season_total_p90, chance_next, remaining_rounds,
                      simulations, model_version)
                    VALUES (2026, %s, 'backtest', 'p2', 2, 0, NULL, 20, %s, %s, 2000, 80, 100, 1500, 2300, 0.9, 23, 2000, 'v')
                """, (after, avg, avg))
    finally:
        conn.close()
    body = fantasy_client.get("/api/fantasy/byes?season=2026").json()
    assert body["round"] == -1
    assert [(r["round"], r["clubs"], [p["avg"] for p in r["players"]]) for r in body["rounds"]] == [
        (1, ["West Coast"], []), (2, ["Geelong"], [90.0])]


def test_no_projections_is_a_404(empty_client):
    assert empty_client.get("/api/fantasy/byes").status_code == 404
