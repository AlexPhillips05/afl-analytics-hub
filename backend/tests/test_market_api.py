import math

import psycopg2
import pytest


@pytest.fixture
def market(client, test_url):
    """The market's tips for the two 2026 backtest games (the seed has none, so other tests see market: null)."""
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("""
                INSERT INTO market_tips (fixture_id, source, home_win_prob, pred_home_margin, squiggle_game_id) VALUES
                  ('F26-1', 'punters', 0.70, 12, 1),     -- Sydney 80 d Geelong 70: market right, off by 2
                  ('F26-2', 'punters', 0.30, -20, 2)     -- West Coast 60 v Sydney 90: market tips Sydney (we tipped WC)
            """)
    finally:
        conn.close()
    return client


def test_each_game_carries_the_market_tip_and_its_outcome(market):
    body = market.get("/api/tips", params={"source": "backtest", "season": 2026, "round": 2}).json()

    [game] = body["games"]
    assert game["tip"] == "West Coast"                               # ours
    assert game["market"] == {
        "tip": "Sydney", "home_win_prob": pytest.approx(0.30), "pred_home_margin": pytest.approx(-20.0),
        "tip_correct": True, "margin_error": pytest.approx(10.0), "bits": pytest.approx(1 + math.log2(0.70)),
    }


def test_a_game_without_a_market_tip_has_none(market):
    body = market.get("/api/tips", params={"season": 2027, "round": 1}).json()
    assert {g["market"] is None for g in body["games"]} == {True}


def test_an_unplayed_game_has_the_market_tip_without_an_outcome(market, test_url):
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("INSERT INTO market_tips (fixture_id, source, home_win_prob, pred_home_margin, squiggle_game_id) "
                        "VALUES ('F27-1b', 'punters', 0.5, NULL, 3)")
    finally:
        conn.close()
    body = market.get("/api/tips", params={"season": 2027, "round": 1}).json()
    upcoming = next(g for g in body["games"] if g["fixture_id"] == "F27-1b")
    assert upcoming["market"]["tip"] == upcoming["home_team"]         # 50%: home, as our tipping rule
    assert (upcoming["market"]["pred_home_margin"], upcoming["market"]["tip_correct"],
            upcoming["market"]["bits"]) == (None, None, None)


def test_season_accuracy_carries_the_market_record_on_the_same_games(market):
    body = market.get("/api/accuracy", params={"source": "backtest", "season": 2026}).json()

    assert (body["games"], body["tips_correct"]) == (2, 1)            # ours, unchanged
    m = body["market"]
    assert (m["games"], m["tips_correct"], m["tip_accuracy"]) == (2, 2, 1.0)
    assert m["bits_per_game"] == pytest.approx(((1 + math.log2(0.70)) + (1 + math.log2(0.70))) / 2)
    assert m["mae"] == pytest.approx((2 + 10) / 2)
    assert [(r["round_number"], r["market"]["tips_correct"]) for r in body["rounds"]] == [(1, 1), (2, 1)]


def test_accuracy_without_market_tips_has_no_market_record(client):
    body = client.get("/api/accuracy", params={"source": "backtest", "season": 2026}).json()
    assert body["market"] is None
    assert {r["market"] is None for r in body["rounds"]} == {True}


def test_accuracy_counts_who_was_right_where_the_tips_differ(market, test_url):
    url = "/api/accuracy"
    body = market.get(url, params={"source": "backtest", "season": 2026}).json()
    assert body["disagreed"] == {"games": 1, "ours": 0, "market": 1, "draws": 0}    # West Coast v Sydney
    assert [r["disagreed"]["games"] for r in body["rounds"]] == [0, 1]

    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:       # Sydney drew Footscray: we tipped Sydney, the market Footscray
            cur.execute("INSERT INTO market_tips (fixture_id, source, home_win_prob, pred_home_margin, squiggle_game_id) "
                        "VALUES ('F27-1a', 'punters', 0.4, -4, 3)")
    finally:
        conn.close()
    live = market.get(url, params={"season": 2027}).json()
    assert live["disagreed"] == {"games": 1, "ours": 0, "market": 0, "draws": 1}


def test_accuracy_without_market_tips_has_no_disagreements(client):
    assert client.get("/api/accuracy", params={"source": "backtest", "season": 2026}).json()["disagreed"] is None
