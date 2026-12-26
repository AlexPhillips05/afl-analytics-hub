import math

import psycopg2
import pytest


def test_health(client):
    assert client.get("/health").json() == {"status": "ok", "database": "ok"}


def test_seasons_newest_first_with_sources(client):
    assert client.get("/api/seasons").json() == [
        {"season": 2027, "sources": ["live"]}, {"season": 2026, "sources": ["backtest"]}]


def test_tips_default_to_the_earliest_round_with_an_unplayed_game(client):
    body = client.get("/api/tips").json()

    assert (body["season"], body["round_number"], body["round_name"], body["source"]) == (2027, 1, "Round 1", "live")
    played, upcoming = body["games"]
    assert (played["home_team"], played["away_team"], played["tip"], played["locked"]) == (
        "Sydney", "Footscray", "Sydney", True)
    assert played["result"] == {"home_score": 70, "away_score": 70, "home_margin": 0, "tip_correct": True,  # draw
                                "margin_error": 9.0, "bits": pytest.approx(1 + 0.5 * math.log2(0.65 * 0.35))}
    assert (upcoming["fixture_id"], upcoming["venue"], upcoming["locked"], upcoming["result"]) == (
        "F27-1b", "Perth Stadium", False, None)
    assert upcoming["home_win_prob"] == pytest.approx(0.55)
    assert (upcoming["home_elo"], upcoming["away_elo"], upcoming["home_vai"], upcoming["away_vai"]) == (
        1500, 1540, 75, 0)   # the working behind the tip


def test_tips_for_a_given_round_and_source(client):
    body = client.get("/api/tips", params={"season": 2027, "round": 2}).json()
    [game] = body["games"]
    assert (game["venue"], game["time_confirmed"], game["tip"]) == (None, False, "Geelong")

    backtest = client.get("/api/tips", params={"source": "backtest", "round": 2}).json()   # season defaults to latest
    result = backtest["games"][0]["result"]                    # West Coast 60 v Sydney 90, tipped West Coast 60%, +5
    assert (backtest["season"], result["tip_correct"], result["margin_error"]) == (2026, False, 35.0)
    assert result["bits"] == pytest.approx(1 + math.log2(0.4))


def test_backtest_default_round_is_the_latest_when_all_played(client):
    body = client.get("/api/tips", params={"source": "backtest"}).json()

    assert (body["season"], body["round_number"]) == (2026, 2)


def test_tips_404_when_nothing_matches(client):
    assert client.get("/api/tips", params={"season": 2027, "round": 9}).status_code == 404
    assert client.get("/api/tips", params={"source": "nonsense"}).status_code == 422


def test_accuracy_counts_locked_played_tips_only(client):
    live = client.get("/api/accuracy").json()
    assert (live["season"], live["games"], live["tips_correct"]) == (2027, 1, 1)   # the unlocked games don't count

    body = client.get("/api/accuracy", params={"source": "backtest", "season": 2026}).json()
    assert (body["games"], body["tips_correct"], body["tip_accuracy"]) == (2, 1, 0.5)
    assert body["bits_per_game"] == pytest.approx(((1 + math.log2(0.75)) + (1 + math.log2(0.4))) / 2)
    assert body["mae"] == pytest.approx((4 + 35) / 2)
    assert [(r["round_number"], r["games"], r["tips_correct"]) for r in body["rounds"]] == [(1, 1, 1), (2, 1, 0)]


def test_accuracy_for_a_season_without_results_is_zero_games(client):
    body = client.get("/api/accuracy", params={"season": 2025}).json()

    assert (body["games"], body["tip_accuracy"], body["rounds"]) == (0, None, [])


def test_rounds_in_order_with_names(client):
    assert client.get("/api/rounds").json() == [
        {"round_number": 1, "round_name": "Round 1"}, {"round_number": 2, "round_name": "Round 2"}]
    assert client.get("/api/rounds", params={"season": 2026, "source": "backtest"}).json() == [
        {"round_number": 1, "round_name": "Round 1"}, {"round_number": 2, "round_name": "Round 2"}]


def test_rounds_for_a_season_without_that_source_is_empty(client):
    assert client.get("/api/rounds", params={"season": 2019}).json() == []
    assert client.get("/api/rounds", params={"season": 2026}).json() == []     # 2026 only has backtest tips


def test_ratings_ranked_highest_first(client):
    body = client.get("/api/ratings").json()

    assert (body["as_of"], body["config_name"]) == ("2027-03-17", "TUNED_CONFIG")
    assert [(r["rank"], r["team"]) for r in body["ratings"]] == [(1, "Sydney"), (2, "Geelong"), (3, "West Coast")]


def test_empty_database(empty_client):
    assert empty_client.get("/api/tips").status_code == 404
    assert empty_client.get("/api/accuracy").status_code == 404
    assert empty_client.get("/api/seasons").json() == []
    assert empty_client.get("/api/rounds").json() == []
    assert empty_client.get("/api/ratings").json() == {"as_of": None, "config_name": None, "ratings": []}


def test_tips_carry_lineup_adjustments_and_notes(client, test_url):
    body = client.get("/api/tips").json()
    assert body["games"][1]["lineup_notes"] == [] and body["games"][1]["home_lineup"] is None
    with psycopg2.connect(test_url) as conn, conn.cursor() as cur:
        cur.execute("""UPDATE predictions SET home_lineup = -21.5, away_lineup = 4.0, lineup_source = 'sheet',
                       lineup_notes = '[{"team": "West Coast", "player": "A B", "change": "out", "elo": -18.2}]'
                       WHERE fixture_id = 'F27-1b' AND source = 'live'""")
    game = client.get("/api/tips").json()["games"][1]
    assert (game["home_lineup"], game["away_lineup"], game["lineup_source"]) == (-21.5, 4.0, "sheet")
    assert game["lineup_notes"] == [{"team": "West Coast", "player": "A B", "change": "out", "elo": -18.2, "since": None}]


def test_tips_round_trip_every_note_tag(client, test_url):
    import json
    notes = [
        {"team": "West Coast", "player": "A", "change": "out", "elo": -40.0, "since": None},
        {"team": "West Coast", "player": "B", "change": "left", "elo": -54.0, "since": None},
        {"team": "West Coast", "player": "C", "change": "back", "elo": 29.0, "since": None},
        {"team": "West Coast", "player": "D", "change": "new", "elo": 32.0, "since": None},
        {"team": "West Coast", "player": "E", "change": "out_since", "elo": None, "since": "2026 R20"},
        {"team": "West Coast", "player": "F", "change": "in", "elo": 5.0},
    ]
    with psycopg2.connect(test_url) as conn, conn.cursor() as cur:
        cur.execute("UPDATE predictions SET lineup_notes = %s WHERE fixture_id = 'F27-1b' AND source = 'live'",
                    (json.dumps(notes),))
    got = client.get("/api/tips").json()["games"][1]["lineup_notes"]
    assert [n["change"] for n in got] == ["out", "left", "back", "new", "out_since", "in"]
    assert got[4]["elo"] is None and got[4]["since"] == "2026 R20"
    assert got[5]["since"] is None


def test_tips_games_carry_their_weather(client, test_url):
    body = client.get("/api/tips", params={"season": 2027, "round": 1}).json()
    assert {g["weather"] is None for g in body["games"]} == {True}
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("INSERT INTO fixture_weather (fixture_id, kind, rain_mm, wind_kmh) VALUES ('F27-1b', 'forecast', 9.6, 22)")
    finally:
        conn.close()
    games = {g["fixture_id"]: g for g in client.get("/api/tips", params={"season": 2027, "round": 1}).json()["games"]}
    assert games["F27-1b"]["weather"] == {"kind": "forecast", "rain_mm": pytest.approx(9.6), "wind_kmh": pytest.approx(22.0)}
