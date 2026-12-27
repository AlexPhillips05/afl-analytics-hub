import json

import psycopg2
import pytest


def _row(pid, after_round, impact, unusual, cba, window=5, source="live", season=2027, prior_games=0,
         last_round=None, games_missed=0):
    contribution = -2.0 if (impact or unusual) < 0 else 2.0
    drivers = [{"measure": "cba_share", "season": cba[0], "recent": cba[1], "contribution": contribution}]
    measures = {"fantasy_points": [80.0, 90.0], "cba_share": list(cba), "disposals": [20.0, 25.0]}
    return (season, after_round, window, source, pid, 1, 9, 80.0, 90.0, impact, unusual, json.dumps(drivers),
            json.dumps(measures), "v", prior_games, last_round, games_missed)


@pytest.fixture
def trends_client(client, test_url):
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("INSERT INTO players (id, given_name, surname) VALUES ('t1', 'Errol', 'Gulden'), "
                        "('t2', 'Max', 'Gawn'), ('t3', 'Nick', 'Daicos')")
            cur.execute("INSERT INTO fantasy_positions (season, from_round, player_id, positions, fallback) VALUES "
                        "(2027, 1, 't1', '{MID}', false), (2027, 1, 't2', '{RUC}', false), "
                        "(2027, 1, 't3', '{DEF,MID}', false)")
            cur.executemany(
                "INSERT INTO player_trends (season, after_round, window_games, source, player_id, team_id, games, "
                "season_fp, recent_fp, impact, unusual, drivers, measures, model_version, prior_games, last_round, "
                "games_missed) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
                [_row("t1", 1, 4.0, 2.0, (0.2, 0.6)), _row("t2", 1, -3.0, -2.5, (0.0, 0.0)),
                 _row("t3", 1, 1.5, 1.2, (0.5, 0.3), prior_games=3, last_round=7, games_missed=2), _row("t1", -1, None, 1.8, (0.2, 0.6)),
                 _row("t1", 1, 2.0, 1.0, (0.2, 0.4), window=3), _row("t1", 2, 1.0, 1.0, (0.2, 0.3),
                                                                    source="backtest", season=2026)])
    finally:
        conn.close()
    return client


def test_seasons_list_newest_first_with_rounds(trends_client):
    assert trends_client.get("/api/fantasy/trends/seasons").json() == [
        {"season": 2027, "source": "live", "rounds": [-1, 1]},
        {"season": 2026, "source": "backtest", "rounds": [2]}]


def test_movers_by_impact_and_defaults(trends_client):
    body = trends_client.get("/api/fantasy/trends?season=2027").json()
    assert body["round"] == 1 and body["window"] == 5 and body["ranking"] == "impact"
    assert [r["player_id"] for r in body["rows"]] == ["t1"] and body["total"] == 1
    top = body["rows"][0]
    assert top["drivers"][0]["measure"] == "cba_share" and top["season_value"] == 80.0 and top["positions"] == ["MID"]
    down = trends_client.get("/api/fantasy/trends?season=2027&direction=down").json()
    assert [r["player_id"] for r in down["rows"]] == ["t2"]


def test_preseason_ranks_by_size_and_other_windows(trends_client):
    pre = trends_client.get("/api/fantasy/trends?season=2027&round=-1").json()
    assert pre["ranking"] == "size" and [r["player_id"] for r in pre["rows"]] == ["t1"]
    w3 = trends_client.get("/api/fantasy/trends?season=2027&window=3").json()
    assert [r["impact"] for r in w3["rows"]] == [2.0]


def test_measure_views_filters_and_validation(trends_client):
    role = trends_client.get("/api/fantasy/trends?season=2027&view=role").json()
    assert role["measure"] == "cba_share" and [r["player_id"] for r in role["rows"]] == ["t1"]
    assert role["rows"][0]["gap"] == pytest.approx(0.4)
    falling = trends_client.get("/api/fantasy/trends?season=2027&view=role&direction=down").json()
    assert [r["player_id"] for r in falling["rows"]] == ["t3"]
    stats = trends_client.get("/api/fantasy/trends?season=2027&view=stats").json()
    assert stats["measure"] == "disposals" and stats["total"] == 3
    mids = trends_client.get("/api/fantasy/trends?season=2027&position=mid").json()
    assert [r["player_id"] for r in mids["rows"]] == ["t1"]  # t3 (DEF/MID) missed 2 games: not a mover
    mids = trends_client.get("/api/fantasy/trends?season=2027&view=stats&position=mid").json()
    assert sorted(r["player_id"] for r in mids["rows"]) == ["t1", "t3"]
    assert [r["player_id"] for r in trends_client.get("/api/fantasy/trends?season=2027&view=stats&q=daic").json()["rows"]] == ["t3"]
    for bad in ("window=4", "view=hot", "direction=sideways", "view=role&measure=goals", "position=GK", "limit=0"):
        assert trends_client.get(f"/api/fantasy/trends?season=2027&{bad}").status_code == 422
    assert trends_client.get("/api/fantasy/trends?season=2030").status_code == 404
    assert trends_client.get("/api/fantasy/trends?season=2027&round=9").status_code == 404


def test_new_fields_returned_and_missed_games_filter_movers_only(trends_client):
    body = trends_client.get("/api/fantasy/trends?season=2027").json()
    assert [r["player_id"] for r in body["rows"]] == ["t1"]  # t3 missed 2 games
    assert body["rows"][0]["games_missed"] == 0 and body["rows"][0]["last_round"] is None
    stats = trends_client.get("/api/fantasy/trends?season=2027&view=stats").json()
    t3 = next(r for r in stats["rows"] if r["player_id"] == "t3")
    assert t3["games_missed"] == 2 and t3["last_round"] == 7 and t3["prior_games"] == 3


def test_injured_and_long_absent_players_are_left_out(trends_client, test_url):
    url = "/api/fantasy/trends?season=2027&view=stats"
    ids = lambda u: sorted(r["player_id"] for r in trends_client.get(u).json()["rows"])     # noqa: E731
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("UPDATE player_trends SET games_missed = 3 WHERE player_id = 't3'")
        assert ids(url) == ["t1", "t2"]
        with conn, conn.cursor() as cur:
            cur.execute("INSERT INTO injury_reports (season, updated_date, player_id, team_id, injury, estimated_return, "
                        "kind, source) VALUES (2027, CURRENT_DATE - 1, 't1', 1, 'Knee', 'Test', 'test', 'live')")
        assert ids(url) == ["t2"]
        with conn, conn.cursor() as cur:                       # pre-season: last season's absence doesn't count
            cur.execute("DELETE FROM injury_reports")
            cur.execute("UPDATE player_trends SET games_missed = 9")
        assert ids("/api/fantasy/trends?season=2027&round=-1") == ["t1"]
    finally:
        conn.close()
