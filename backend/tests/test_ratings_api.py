import psycopg2


def test_rating_seasons_newest_first(client):
    assert client.get("/api/ratings/seasons").json() == [2028, 2027, 2026]


def test_history_defaults_to_the_latest_season_with_ratings(client):
    body = client.get("/api/ratings/history").json()

    assert (body["season"], body["as_of"], body["points_per_elo"]) == (2027, "2027-03-17", 0.125)
    assert body["slots"] == [{"key": "start", "label": "Start"}, {"key": "R1", "label": "1"}]
    assert [(t["team"], t["rating"]) for t in body["teams"]] == [("Sydney", 1558), ("Footscray", 1498)]


def test_history_lines_with_games_and_a_bye(client):
    body = client.get("/api/ratings/history", params={"season": 2026}).json()

    assert [s["key"] for s in body["slots"]] == ["start", "R1", "R2"]
    teams = {t["team"]: t for t in body["teams"]}
    assert [t["team"] for t in body["teams"]] == ["Sydney", "Geelong", "West Coast"]
    sydney = teams["Sydney"]["points"]
    assert [(p["slot"], p["rating"], p["change"]) for p in sydney] == [("start", 1550, 0), ("R1", 1560, 10),
                                                                       ("R2", 1570, 10)]
    assert sydney[2]["game"] == {"opponent": "West Coast", "venue": "Perth Stadium", "score_for": 90,
                                 "score_against": 60, "date": "2026-03-26"}
    west_coast = teams["West Coast"]["points"]
    assert [(p["slot"], p["rating"], p["bye"]) for p in west_coast] == [("start", 1480, False), ("R1", 1480, True),
                                                                        ("R2", 1470, False)]
    assert [p["slot"] for p in teams["Geelong"]["points"]] == ["start", "R1"]


def test_unknown_season_is_404(client):
    assert client.get("/api/ratings/history", params={"season": 1990}).status_code == 404


def test_points_per_elo_is_null_before_the_pipeline_stores_it(client, test_url):
    conn = psycopg2.connect(test_url)
    with conn, conn.cursor() as cur:
        cur.execute("DELETE FROM rating_scale")
    conn.close()

    assert client.get("/api/ratings/history").json()["points_per_elo"] is None
    assert client.get("/api/ladder").json()["points_per_elo"] is None


def test_preseason_history_is_the_carried_over_ratings(client):
    body = client.get("/api/ratings/history", params={"season": 2028}).json()

    assert (body["season"], body["as_of"]) == (2028, None)
    assert body["slots"] == [{"key": "start", "label": "Start"}]
    assert [(t["team"], t["rating"]) for t in body["teams"]] == [("Sydney", 1546.4), ("Geelong", 1492.0)]
    assert body["teams"][0]["points"] == [{"slot": "start", "rating": 1546.4, "change": 0.0, "bye": False, "game": None}]


def test_empty_database(empty_client):
    assert empty_client.get("/api/ratings/seasons").json() == []
    assert empty_client.get("/api/ratings/history").status_code == 404
