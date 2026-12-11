from datetime import datetime, timezone

import pytest


def test_ladder_seasons_newest_first(client):
    assert client.get("/api/ladder/seasons").json() == [2028, 2027, 2026]


def test_live_season_actual_standings_with_projection(client):
    body = client.get("/api/ladder", params={"season": 2027}).json()

    assert (body["season"], body["finals_spots"], body["as_of"], body["latest_round"], body["status"]) == (
        2027, 10, "2027-03-17", "Round 1", "in-progress")
    run = body["projection_run"]
    assert run["simulations"] == 10000
    # Compare instants: psycopg2 may return the time in the database's own zone (e.g. +08:00).
    assert datetime.fromisoformat(run["generated_at"].replace("Z", "+00:00")) == datetime(2027, 3, 18, tzinfo=timezone.utc)
    teams = [(t["rank"], t["team"], t["played"], t["draws"], t["points"]) for t in body["teams"]]
    # Sydney and Footscray drew 70-70: level on points, percentage and points for, so name order.
    assert teams == [(1, "Footscray", 1, 1, 2), (2, "Sydney", 1, 1, 2), (3, "Geelong", 0, 0, 0),
                     (4, "West Coast", 0, 0, 0)]
    sydney = body["teams"][1]
    assert sydney["percentage"] == pytest.approx(100.0)
    assert sydney["projection"] == {"expected_wins": 1.6, "expected_points": 8.4, "expected_percentage": 104.2,
                                    "finals": 1.0, "top4": 1.0, "first": 0.45, "positions": [0.45, 0.3, 0.15, 0.1]}


def test_past_season_final_ladder_without_projection(client):
    body = client.get("/api/ladder", params={"season": 2026}).json()

    assert (body["status"], body["projection_run"], body["finals_spots"]) == ("final", None, 10)
    sydney, geelong, west_coast = body["teams"]
    assert (sydney["team"], sydney["wins"], sydney["points_for"], sydney["points_against"], sydney["points"]) == (
        "Sydney", 2, 170, 130, 8)
    assert sydney["percentage"] == pytest.approx(170 / 130 * 100)
    assert (geelong["team"], west_coast["team"]) == ("Geelong", "West Coast")   # 87.5% beats 66.7%
    assert sydney["projection"] is None


def test_default_is_the_latest_season_and_pre_season_orders_by_projection(client):
    body = client.get("/api/ladder").json()

    assert (body["season"], body["status"], body["as_of"], body["latest_round"]) == (2028, "pre-season", None, None)
    assert [t["team"] for t in body["teams"]] == ["Geelong", "Sydney"]   # projected points 2.4 v 1.6
    assert [t["played"] for t in body["teams"]] == [0, 0]


def test_unknown_season_is_404(client):
    assert client.get("/api/ladder", params={"season": 1999}).status_code == 404


def test_empty_database_ladder(empty_client):
    assert empty_client.get("/api/ladder").status_code == 404
    assert empty_client.get("/api/ladder/seasons").json() == []


def test_ladder_order_ties_break_on_points_for_then_name(client, test_url):
    # Season 2019 is added inside the test so the shared SEED (and its other tests) stay as they are.
    import psycopg2

    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("""
                INSERT INTO teams (id, name, state) VALUES (11, 'Western', 'VIC'), (12, 'Gold', 'QLD'),
                    (13, 'Brisbane', 'QLD'), (14, 'Hawk', 'VIC'), (15, 'Adelaide', 'SA'), (16, 'Port', 'SA');
                INSERT INTO matches (id, afltables_game, season, round_number, round_code, is_final, date, venue_id,
                                     home_team_id, away_team_id, home_goals, home_behinds, away_goals, away_behinds)
                VALUES ('t19-1', 101, 2019, 1, 'R1', false, '2019-03-21', 1, 11, 12, 16, 4, 8, 2),   -- 100-50
                       ('t19-2', 102, 2019, 1, 'R1', false, '2019-03-21', 1, 13, 14, 10, 0, 5, 0),   -- 60-30
                       ('t19-3', 103, 2019, 1, 'R1', false, '2019-03-22', 1, 15, 16, 10, 0, 5, 0);   -- 60-30
            """)
    finally:
        conn.close()

    body = client.get("/api/ladder", params={"season": 2019}).json()

    # Western, Brisbane and Adelaide: 4 points and 200%. Points for (100 v 60) splits Western from the others;
    # Brisbane and Adelaide have identical records, so alphabetical. Then the losers by percentage and name.
    assert [t["team"] for t in body["teams"]] == ["Western", "Adelaide", "Brisbane", "Gold", "Hawk", "Port"]


def test_ladder_ratings(client):
    def ratings(season):
        body = client.get("/api/ladder", params={"season": season}).json()
        return body["points_per_elo"], {t["team"]: t["rating"] for t in body["teams"]}

    # The latest fixtured season reads the stored next-game ratings.
    assert ratings(2028) == (0.125, {"Sydney": 1546.4, "Geelong": 1492.0})
    # Other seasons: each club's last rating of that season (none yet: null).
    assert ratings(2027) == (0.125, {"Footscray": 1498, "Sydney": 1558, "Geelong": None, "West Coast": None})
    assert ratings(2026) == (0.125, {"Sydney": 1570, "Geelong": 1490, "West Coast": 1470})
