import psycopg2
import pytest

from app.chances import slot


@pytest.fixture
def chances(client, test_url):
    conn = psycopg2.connect(test_url)
    rows = [(2026, r, src, team, flag) for src, r, team, flag in [
        ("backtest", -1, 1, 0.3), ("backtest", -1, 2, 0.5), ("backtest", 1, 1, 0.6), ("backtest", 1, 2, 0.2),
        ("backtest", 3, 1, 1.0), ("backtest", 3, 2, 0.0)]] + [(2027, 1, "live", 1, 0.25), (2027, 1, "backtest", 1, 0.9)]
    try:
        with conn, conn.cursor() as cur:
            cur.executemany("""
                INSERT INTO finals_projections (season, after_round, source, team_id, simulations, generated_at, p_finals,
                    p_top4, p_last8, p_last6, p_prelim, p_grand_final, p_premier)
                VALUES (%s, %s, %s, %s, 10000, now(), 1, 0.9, 0.8, 0.7, 0.6, 0.5, %s)""", rows)
    finally:
        conn.close()
    return client


def test_chances_by_round_with_the_likeliest_premier_first(chances):
    body = chances.get("/api/ladder/chances", params={"season": 2026}).json()
    assert (body["source"], body["finals_spots"], body["simulations"]) == ("backtest", 10, 10000)
    # The season's last home-and-away round is 2, so round 3 is the first finals week.
    assert [(s["round"], s["label"]) for s in body["slots"]] == [(-1, "Pre"), (1, "1"), (3, "WC")]
    assert [t["team"] for t in body["teams"]] == ["Sydney", "Geelong"]
    assert [p["premier"] for p in body["teams"][0]["points"]] == [0.3, 0.6, 1.0]
    assert body["teams"][0]["points"][0] == {"round": -1, "finals": 1, "top4": 0.9, "last8": 0.8, "last6": 0.7,
                                             "prelim": 0.6, "grand_final": 0.5, "premier": 0.3}


def test_live_rows_win_and_the_latest_season_is_the_default(chances):
    body = chances.get("/api/ladder/chances").json()
    assert (body["season"], body["source"], body["teams"][0]["points"][0]["premier"]) == (2027, "live", 0.25)
    assert chances.get("/api/ladder/chances/seasons").json() == [2027, 2026]


def test_no_chances_is_404(client):
    assert client.get("/api/ladder/chances").status_code == 404
    assert client.get("/api/ladder/chances", params={"season": 1999}).status_code == 404
    assert client.get("/api/ladder/chances/seasons").json() == []


def test_the_ladder_carries_the_flag_chance_when_stored(chances):
    teams = chances.get("/api/ladder", params={"season": 2026, "round": 1}).json()["teams"]
    assert {t["team"]: t["projection"]["premier"] for t in teams} == {"Sydney": 0.6, "Geelong": 0.2, "West Coast": None}


def test_finals_weeks_are_named_by_the_seasons_format():
    assert [slot(r, 2026, 24)["label"] for r in (0, 24, 25, 26, 29)] == ["OR", "24", "WC", "W1", "GF"]
    assert [slot(r, 2025, 24)["label"] for r in (25, 26, 27, 28)] == ["W1", "SF", "PF", "GF"]
    assert slot(5, 2027, None)["name"] == "After Round 5"
