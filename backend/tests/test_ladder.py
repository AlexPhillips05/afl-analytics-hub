from datetime import datetime, timezone

import pytest


def test_ladder_seasons_newest_first(client):
    assert client.get("/api/ladder/seasons").json() == [2028, 2027, 2026]


def test_live_season_actual_standings_with_projection(client):
    body = client.get("/api/ladder", params={"season": 2027}).json()

    assert (body["season"], body["finals_spots"], body["as_of"], body["latest_round"], body["status"]) == (
        2027, 10, "2027-03-17", "Round 1", "in-progress")
    assert body["final_round"] is None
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
                                    "finals": 1.0, "top4": 1.0, "first": 0.45, "positions": [0.45, 0.3, 0.15, 0.1], "premier": None}


def test_past_season_final_ladder_without_projection(client):
    body = client.get("/api/ladder", params={"season": 2026}).json()

    assert (body["status"], body["projection_run"], body["finals_spots"]) == ("final", None, 10)
    assert body["final_round"] == 2   # the season's last home-and-away round: the picker's way back to this ladder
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


def test_rounds_prefer_live_then_backtest(client):
    assert client.get("/api/ladder/rounds", params={"season": 2026}).json() == [-1, 1]
    assert client.get("/api/ladder/rounds", params={"season": 2027}).json() == [1]
    assert client.get("/api/ladder/rounds", params={"season": 2019}).json() == []


def test_replay_round_shows_standings_then_projection_and_finish(client):
    body = client.get("/api/ladder", params={"season": 2026, "round": 1}).json()

    assert (body["after_round"], body["source"], body["as_of"]) == (1, "backtest", "2026-03-19")
    played = {t["team"]: t["played"] for t in body["teams"]}
    assert played == {"Sydney": 1, "Geelong": 1, "West Coast": 0}        # the round-3 game isn't counted yet
    # Sydney 4 pts; Geelong 0 pts at 87.5% (lost 70-80) is above West Coast 0 pts, no games (0%)
    assert [t["team"] for t in body["teams"]] == ["Sydney", "Geelong", "West Coast"]
    assert {t["team"]: t["finished"] for t in body["teams"]} == {"Sydney": 1, "Geelong": 2, "West Coast": 3}
    assert body["teams"][0]["projection"]["finals"] == 1.0
    assert body["final_round"] == 2   # a replay of a complete season still names its final round


def test_pre_season_replay_orders_by_projection(client):
    body = client.get("/api/ladder", params={"season": 2026, "round": -1}).json()

    assert (body["after_round"], body["status"], body["as_of"]) == (-1, "pre-season", None)
    assert [t["team"] for t in body["teams"]] == ["Sydney", "Geelong", "West Coast"]
    assert all(t["played"] == 0 for t in body["teams"])
    assert all(t["finished"] is not None for t in body["teams"])


def test_unknown_round_is_404(client):
    assert client.get("/api/ladder", params={"season": 2026, "round": 5}).status_code == 404


def test_no_round_keeps_todays_behaviour(client):
    past = client.get("/api/ladder", params={"season": 2026}).json()
    assert (past["after_round"], past["source"], past["projection_run"]) == (None, None, None)
    assert all(t["finished"] is None and t["projection"] is None for t in past["teams"])
    live = client.get("/api/ladder", params={"season": 2027}).json()
    assert (live["after_round"], live["source"]) == (1, "live")


def test_replay_ratings_are_as_at_the_round(client):
    def ratings(**params):
        body = client.get("/api/ladder", params={"season": 2026, **params}).json()
        return {t["team"]: t["rating"] for t in body["teams"]}

    # Pre-season: the rating going into each club's first game (West Coast had a bye in round 1).
    assert ratings(round=-1) == {"Sydney": 1550, "Geelong": 1500, "West Coast": 1480}
    # After round 1: Sydney's next game (1560 going in), Geelong has none left so its last post rating, West Coast unchanged.
    assert ratings(round=1) == {"Sydney": 1560, "Geelong": 1490, "West Coast": 1480}
    assert ratings() != ratings(round=-1)


def test_live_projection_only_while_the_season_is_in_progress(client, test_url):
    import psycopg2

    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("""
                INSERT INTO ladder_projections (season, after_round, source, team_id, as_of, simulations, generated_at,
                    expected_wins, expected_points, expected_percentage, p_finals, p_top4, p_first, positions)
                VALUES (2026, 2, 'live', 1, '2026-03-26', 10000, '2026-03-27 00:00+00', 2, 8, 120, 1, 1, 1, '{1,0,0}');
            """)
    finally:
        conn.close()

    done = client.get("/api/ladder", params={"season": 2026}).json()
    assert (done["after_round"], done["projection_run"]) == (None, None)
    assert all(t["projection"] is None for t in done["teams"])
    replay = client.get("/api/ladder", params={"season": 2026, "round": 2}).json()
    assert (replay["after_round"], replay["source"]) == (2, "live")


def test_rank_change_is_movement_since_the_previous_round(client, test_url):
    # Season 2018 is added inside the test so the shared SEED stays as it is.
    import psycopg2

    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("""
                INSERT INTO teams (id, name, state) VALUES (21, 'Ant', 'VIC'), (22, 'Bee', 'VIC'), (23, 'Cat', 'VIC'),
                    (24, 'Dog', 'VIC');
                INSERT INTO matches (id, afltables_game, season, round_number, round_code, is_final, date, venue_id,
                                     home_team_id, away_team_id, home_goals, home_behinds, away_goals, away_behinds)
                VALUES ('t18-1', 201, 2018, 1, 'R1', false, '2018-03-22', 1, 21, 22, 16, 4, 8, 2),   -- Ant 100-50 Bee
                       ('t18-2', 202, 2018, 1, 'R1', false, '2018-03-23', 1, 23, 24, 10, 0, 9, 0),   -- Cat 60-54 Dog
                       ('t18-3', 203, 2018, 2, 'R2', false, '2018-03-29', 1, 24, 21, 20, 0, 5, 0),   -- Dog 120-30 Ant
                       ('t18-4', 204, 2018, 2, 'R2', false, '2018-03-30', 1, 22, 23, 10, 0, 9, 0);   -- Bee 60-54 Cat
            """)
    finally:
        conn.close()

    body = client.get("/api/ladder", params={"season": 2018}).json()

    # After R1: Ant 1 (200%), Cat 2 (111%), Dog 3, Bee 4. After R2, all on 4 points: Dog 193%, Cat 100%, Ant 76%,
    # Bee 71%. Positive = moved up.
    ranks = {t["team"]: (t["rank"], t["rank_change"]) for t in body["teams"]}
    assert ranks == {"Dog": (1, 2), "Cat": (2, 0), "Ant": (3, -2), "Bee": (4, 0)}


def test_rank_change_is_null_before_a_second_round(client):
    after_first = client.get("/api/ladder", params={"season": 2027}).json()       # only round 1 played
    assert {t["rank_change"] for t in after_first["teams"]} == {None}
    pre_season = client.get("/api/ladder", params={"season": 2028}).json()
    assert {t["rank_change"] for t in pre_season["teams"]} == {None}
    replay_r1 = client.get("/api/ladder", params={"season": 2026, "round": 1}).json()
    assert {t["rank_change"] for t in replay_r1["teams"]} == {None}
    final = client.get("/api/ladder", params={"season": 2026}).json()            # round 2 vs round 1: no one moved
    assert {t["team"]: t["rank_change"] for t in final["teams"]} == {"Sydney": 0, "Geelong": 0, "West Coast": 0}
