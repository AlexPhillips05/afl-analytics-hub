import math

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
    assert played["result"] == {"home_score": 70, "away_score": 70, "home_margin": 0, "tip_correct": True}  # draw
    assert (upcoming["fixture_id"], upcoming["venue"], upcoming["locked"], upcoming["result"]) == (
        "F27-1b", "Perth Stadium", False, None)
    assert upcoming["home_win_prob"] == pytest.approx(0.55)


def test_tips_for_a_given_round_and_source(client):
    body = client.get("/api/tips", params={"season": 2027, "round": 2}).json()
    [game] = body["games"]
    assert (game["venue"], game["time_confirmed"], game["tip"]) == (None, False, "Geelong")

    backtest = client.get("/api/tips", params={"source": "backtest", "round": 2}).json()   # season defaults to latest
    assert (backtest["season"], backtest["games"][0]["result"]["tip_correct"]) == (2026, False)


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


def test_ratings_ranked_highest_first(client):
    body = client.get("/api/ratings").json()

    assert (body["as_of"], body["config_name"]) == ("2027-03-17", "TUNED_CONFIG")
    assert [(r["rank"], r["team"]) for r in body["ratings"]] == [(1, "Sydney"), (2, "Geelong"), (3, "West Coast")]


def test_empty_database(empty_client):
    assert empty_client.get("/api/tips").status_code == 404
    assert empty_client.get("/api/accuracy").status_code == 404
    assert empty_client.get("/api/seasons").json() == []
    assert empty_client.get("/api/ratings").json() == {"as_of": None, "config_name": None, "ratings": []}
