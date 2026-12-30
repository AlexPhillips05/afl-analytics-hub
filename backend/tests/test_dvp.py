from datetime import date

import psycopg2
import pytest

from app.dvp import DvpGame, DvpRow, build_dvp, differences, match_ups, prepare


def g(player, opp, round_, points, line="DEF", team="Carlton"):
    return DvpGame(player, opp, team, f"{opp}-{round_}", round_, date(2026, 4, round_ + 1), line, points)


def cell(board, club, position):
    return next(c for t in board["teams"] if t["team"] == club for c in t["cells"] if c["position"] == position)


def test_difference_is_from_his_other_games():
    games = [g("a", "Sydney", r, p) for r, p in enumerate((60, 60, 60, 100), start=1)]
    assert differences(games, {})[3] == 40                       # his own 100 isn't in the 60 he is compared with
    assert differences(games[:3], {}) == [None] * 3              # two other games: too few
    # Three others, so last season's latest two make up five: (60 * 3 + 80 + 80) / 5 = 68.
    assert differences(games, {"a": [80, 80, 0]})[3] == 32


def test_first_game_uses_last_season():
    assert differences([g("a", "Sydney", 0, 90)], {"a": [70, 70, 70, 70, 70, 0]}) == [20]


def test_board_positions_byes_and_last_five():
    prev = {"a": [50] * 5, "b": [80] * 5}
    games = [g("a", "Sydney", r, 50) for r in range(1, 7)] + [
        g("b", "Geelong", 1, 80), g("b", "Sydney", 7, 100), g("c", "Geelong", 2, 30, None),
        g("d", "Sydney", 7, 90, "MID")]
    board = build_dvp(games, prev)
    assert [r["label"] for r in board["rounds"]] == [f"R{i}" for i in range(1, 8)]
    assert [t["team"] for t in board["teams"]] == ["Geelong", "Sydney"] and board["teams"][1]["games"] == 7
    syd = cell(board, "Sydney", "DEF")
    assert syd["season"]["avg"] == pytest.approx(400 / 7) and syd["season"]["scores"] == 7
    assert syd["last"]["avg"] == 60 and syd["last"]["scores"] == 5
    assert syd["last"]["diff"] == pytest.approx(20 / 5)          # b: 100 against (80 + four 80s) / 5
    assert cell(board, "Sydney", "MID")["season"]["avg"] == 90
    assert cell(board, "Sydney", "MID")["rounds"][0] == {"opponent": "Carlton", "avg": None, "diff": None, "scores": 0}
    gee = cell(board, "Geelong", "ALL")
    assert gee["rounds"][2]["opponent"] is None                  # bye
    assert gee["season"]["avg"] == 55                            # c was never named on the field: overall only
    assert gee["rounds"][1]["diff"] is None and gee["rounds"][1]["avg"] == 30
    assert board["league"]["RUC"] is None


def test_match_up_is_the_boards_figure_for_the_position_he_plays():
    prev = {"a": [50] * 5, "b": [80] * 5}
    games = [g("a", "Geelong", 1, 50, "MID"), g("a", "Geelong", 2, 50, "MID"), g("a", "Sydney", 3, 60, "FWD"),
             g("b", "Sydney", 3, 90, "MID")]
    board = build_dvp(games, prev)
    ups = match_ups(games, prev, {"a": ["FWD", "MID"], "b": ["DEF"], "c": ["MID"]},
                    {"a": "Sydney", "b": "Sydney", "c": "Sydney", "d": "Sydney", "e": "Carlton"})
    assert ups["a"] == {"position": "MID", "diff": cell(board, "Sydney", "MID")["season"]["diff"]}   # mostly a MID lately
    assert "b" not in ups                                         # listed DEF only: nobody has played there v Sydney
    assert ups["c"]["position"] == "MID"                          # no games: his first position
    assert "d" not in ups and "e" not in ups                      # no position; no games against them


def row(season, round_, position, points=70, tog=80):
    return DvpRow("a", "Sydney", "Carlton", f"{season}-{round_}", season, round_, date(season, 4, round_), position,
                      tog, points)


def test_position_is_the_named_line_and_the_bench_takes_the_latest_listing():
    rows = [row(2025, 1, "HFFL"), row(2026, 1, "INT"), row(2026, 2, "C"), row(2026, 3, "SUB"), row(2026, 4, "RK"),
            row(2026, 5, "INT"), row(2026, 6, "CHB")]
    games, _ = prepare(rows, 2026)
    assert [x.line for x in games] == ["FWD", "MID", "MID", "RUC", "RUC", "DEF"]
    assert [x.line for x in prepare(rows[1:3], 2026)[0]] == ["MID", "MID"]     # nothing earlier: his next listing
    assert prepare(rows[1:2], 2026)[0][0].line is None


def test_taking_the_kick_ins_is_defence_whatever_the_sheet_says():
    def lines(position, **own):
        club = DvpRow("b", "Sydney", "Carlton", "m1", 2026, 1, date(2026, 4, 1), "C", 80, 70, cba=60, ruck=70, kick_ins=9)
        games, _ = prepare([club, DvpRow("a", "Sydney", "Carlton", "m1", 2026, 1, date(2026, 4, 1), position, 80, 70, **own),
                            DvpRow("a", "Geelong", "Carlton", "m2", 2026, 2, date(2026, 4, 2), "INT", 80, 70)], 2026)
        return [x.line for x in games if x.player_id == "a"]
    assert lines("C", kick_ins=1) == ["DEF", "DEF"]              # exactly 10%; the bench next week follows it
    assert lines("C", kick_ins=0) == ["MID", "MID"]
    assert lines("INT", kick_ins=5) == ["DEF", "DEF"]
    assert lines("C", kick_ins=5, cba=10) == ["MID", "MID"]      # 10 of 70 attendances / 4: 57% of centre bounces
    assert lines("RK", kick_ins=5, ruck=40) == ["RUC", "RUC"]


def test_low_time_on_ground_and_2020_are_left_out():
    games, previous = prepare([row(2025, 1, "C", 60), row(2025, 2, "C", 90), row(2025, 3, "C", 5, tog=20),
                               row(2026, 1, "FF", 10, tog=49), row(2026, 2, "INT", 50)], 2026)
    assert previous == {"a": [90, 60]}                            # latest first
    assert [(x.fantasy, x.line) for x in games] == [(50, "FWD")]  # a short game still says where he was named
    assert prepare([row(2020, 1, "C"), row(2021, 1, "INT")], 2021)[1] == {}


@pytest.fixture
def dvp_client(client, test_url):
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("INSERT INTO players (id, given_name, surname) VALUES ('s1', 'Errol', 'Gulden')")
            cur.execute("SELECT id, round_number FROM matches WHERE season = 2026 AND NOT is_final AND "
                        "1 IN (home_team_id, away_team_id) ORDER BY round_number")
            for (match, _), (points, position) in zip(cur.fetchall(), ((110, "FF"), (50, "C"))):
                cur.execute("INSERT INTO player_matches (match_id, player_id, team_id, time_on_ground, kick_ins, fantasy_points, position) "
                            "VALUES (%s, 's1', 1, 80, 0, %s, %s)", (match, points, position))
    finally:
        conn.close()
    return client


def test_api_uses_the_opponent_and_the_named_position(dvp_client):
    body = dvp_client.get("/api/fantasy/dvp?season=2026").json()
    assert body["season"] == 2026
    assert "Sydney" not in [t["team"] for t in body["teams"]]           # his own club concedes nothing here
    assert body["league"]["FWD"] == 110 and body["league"]["MID"] == 50
    assert dvp_client.get("/api/fantasy/dvp").json()["season"] == 2026


def test_api_validation(dvp_client):
    assert dvp_client.get("/api/fantasy/dvp?season=2019").status_code == 404


def test_api_empty_database(empty_client):
    assert empty_client.get("/api/fantasy/dvp").status_code == 404


def test_api_leaves_out_low_time_on_ground(dvp_client, test_url):
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("UPDATE player_matches SET time_on_ground = 49 WHERE fantasy_points = 110")
    finally:
        conn.close()
    assert dvp_client.get("/api/fantasy/dvp?season=2026").json()["league"]["FWD"] is None
