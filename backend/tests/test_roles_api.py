import psycopg2
import pytest

COLUMNS = ("match_id", "player_id", "team_id", "time_on_ground", "centre_bounce_attendances", "kick_ins",
           "kick_ins_play_on", "ruck_contests", "fantasy_points", "hitouts")


@pytest.fixture
def roles_client(client, test_url):
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("INSERT INTO players (id, given_name, surname) VALUES ('s1', 'Errol', 'Gulden'), "
                        "('s2', 'Tom', 'Papley'), ('s3', 'Brodie', 'Grundy'), ('g1', 'Max', 'Holmes'), "
                        "('w1', 'Tim', 'Kelly'), ('b1', 'Marcus', 'Bontempelli')")
            cur.execute("INSERT INTO matches (id, afltables_game, season, round_number, round_code, is_final, date, "
                        "venue_id, home_team_id, away_team_id, home_goals, home_behinds, away_goals, away_behinds) "
                        "VALUES ('afltables-9', 9, 2026, 25, 'QF', true, '2026-09-05', 1, 1, 2, 10, 10, 9, 9)")
            rows = [
                ("afltables-1", "s1", 1, 80, 20, 0, 0, 0, 110, 0), ("afltables-1", "s2", 1, 80, 8, 5, 4, 0, 50, 0),
                ("afltables-1", "s3", 1, 85, 0, 0, 0, 30, 50, 18), ("afltables-1", "g1", 2, 85, 24, 1, 0, 0, 50, 0),
                ("afltables-2", "s1", 1, 80, 12, 0, 0, 0, 50, 0), ("afltables-2", "s2", 1, 80, 12, 3, 3, 0, 50, 0),
                ("afltables-2", "w1", 3, 80, None, None, None, 0, 50, 0),
                ("afltables-9", "s1", 1, 80, 30, 0, 0, 0, 50, 0),                     # final: never counted
                ("afltables-3", "b1", 4, 90, 28, 0, 0, 0, 50, 0),                     # 2027, Footscray
            ]
            cur.executemany(f"INSERT INTO player_matches ({', '.join(COLUMNS)}) VALUES "
                            f"({', '.join(['%s'] * len(COLUMNS))})", rows)
    finally:
        conn.close()
    return client


def test_seasons_newest_first_with_latest_round(roles_client):
    assert roles_client.get("/api/fantasy/roles/seasons").json() == [
        {"season": 2027, "latest_round": 1}, {"season": 2026, "latest_round": 2}]


def test_cba_board_defaults_and_shares(roles_client):
    body = roles_client.get("/api/fantasy/roles?season=2026").json()
    assert body["stat"] == "cba" and body["team"] is None
    assert body["rounds"] == [{"round": 1, "label": "R1"}, {"round": 2, "label": "R2"}]
    assert [p["name"] for p in body["players"]] == ["Max Holmes", "Errol Gulden", "Tom Papley"]
    gulden = body["players"][1]
    assert gulden["team"] == "Sydney" and gulden["games"] == 2 and gulden["total"] == 32   # the final is left out
    assert gulden["cells"][0]["share"] == pytest.approx(20 / 7)
    holmes = body["players"][0]
    assert holmes["cells"][1]["status"] == "bye"                                         # Geelong didn't play R2


def test_kick_ins_ruck_and_team_filter(roles_client):
    ki = roles_client.get("/api/fantasy/roles?season=2026&stat=kickins").json()
    assert [p["name"] for p in ki["players"]] == ["Tom Papley", "Max Holmes"]
    assert ki["players"][0]["play_on_pct"] == pytest.approx(7 / 8)
    ruck = roles_client.get("/api/fantasy/roles?season=2026&stat=ruck&team=Sydney").json()
    assert ruck["team"] == "Sydney" and [p["name"] for p in ruck["players"]] == ["Brodie Grundy"]
    assert ruck["players"][0]["cells"][1]["status"] == "dnp"
    latest = roles_client.get("/api/fantasy/roles").json()
    assert latest["season"] == 2027 and latest["players"][0]["team"] == "Footscray"


def test_validation(roles_client):
    assert roles_client.get("/api/fantasy/roles?season=2026&stat=hitouts").status_code == 422
    assert roles_client.get("/api/fantasy/roles?season=2026&team=Tasmania").status_code == 422
    assert roles_client.get("/api/fantasy/roles?season=2019").status_code == 404


def test_empty_database(empty_client):
    assert empty_client.get("/api/fantasy/roles/seasons").json() == []
    assert empty_client.get("/api/fantasy/roles").status_code == 404


def test_fantasy_stat(roles_client):
    body = roles_client.get("/api/fantasy/roles?season=2026&stat=fantasy&team=Sydney").json()
    assert body["stat"] == "fantasy"
    gulden = next(p for p in body["players"] if p["name"] == "Errol Gulden")
    assert gulden["cells"][0]["count"] == 110 and gulden["cells"][0]["share"] == pytest.approx(110 / 210)
    assert gulden["total"] == 160   # 110 + 50; the final's 50 left out


def test_ruck_hitouts(roles_client):
    body = roles_client.get("/api/fantasy/roles?season=2026&stat=ruck&team=Sydney").json()
    grundy = body["players"][0]
    assert grundy["cells"][0]["hitouts"] == 18 and grundy["hitout_pct"] == pytest.approx(18 / 30)
