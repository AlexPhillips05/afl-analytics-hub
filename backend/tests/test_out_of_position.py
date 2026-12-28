from dataclasses import replace
from datetime import date

import psycopg2
import pytest

from app.out_of_position import RoleRow, check_update, find, judge, stats_role


def row(round_, position="INT", player="a", season=2026, points=60, cba=0, ruck=0, stops=0, shots=0, tog=80, team="Sydney"):
    return RoleRow(player, player.upper(), team, f"{season}-{round_}", season, round_, date(season, 4, round_ + 1), position,
                   tog, points, cba, ruck, stops, 0, shots, 0)


def five(position="INT", **kw):
    """Five games, with three team-mates sharing the centre bounces and rucks so shares mean something."""
    mates = [row(r, "INT", player="mate", cba=80, ruck=50) for r in range(1, 6)]
    return mates + [row(r, position, **kw) for r in range(1, 6)]


def only(rows, listed, after=5, season=2026):
    players = find(rows, {"a": listed}, season, after)["players"]
    return players[0] if players else None


def test_stats_role():
    assert stats_role(0.5, 0.4, 5, 0) == "RUC"                 # a ruckman is at the centre bounces too
    assert stats_role(0.5, 0, 2, 1) == "INS"
    assert stats_role(0.3, 0, 1, 2) == "OUT"                   # a part-time midfielder isn't a forward
    assert stats_role(0, 0, 8, 0) == "DEF"
    assert stats_role(0, 0, 2, 2) == "FWD"
    assert stats_role(0, 0, 0, 0.5) == "OUT"                   # quiet games alone don't make a forward
    assert stats_role(0, 0, 2, 0, 0.4) == "DEF"                # kick-ins: a defender whatever else he does
    assert stats_role(0.3, 0, 2, 1, 0.1) == "DEF"
    assert stats_role(0.6, 0, 2, 1, 0.3) == "INS"              # unless he is a regular at the centre bounces
    assert stats_role(None, None, None, None) == "OUT"


@pytest.mark.parametrize("listed,named,stats,expected", [
    (["FWD"], "MID", "INS", ("INS", "strong")),
    (["DEF"], "MID", "OUT", ("OUT", "strong")),
    (["FWD"], None, "INS", ("INS", "possible")),
    (["FWD"], "FWD", "INS", ("INS", "possible")),              # the stats see it first
    (["MID"], "FWD", "OUT", ("FWD", "possible")),
    (["MID"], "FWD", "INS", None),                             # named forward, still at the centre bounces
    (["FWD"], None, "OUT", None),
    (["MID", "FWD"], "FWD", "FWD", None),
    (["RUC"], "DEF", "DEF", ("DEF", "strong")),
])
def test_judge(listed, named, stats, expected):
    assert judge(listed, named, stats) == expected


def test_forward_playing_inside_midfield_is_a_target():
    p = only(five("C", cba=20, points=95), ["FWD"])
    assert (p["role"], p["evidence"], p["group"]) == ("INS", "strong", "target")
    assert p["cba_share"] == pytest.approx(0.8) and p["recent_avg"] == 95      # 20 of (100 / 4)
    assert (p["named"], p["named_games"], p["games"], p["compared_with"]) == ("MID", 5, 5, "FWD")


def test_midfielder_playing_forward_is_careful_and_dual_positions_use_the_better_one():
    assert only(five("FF", shots=3), ["MID"])["group"] == "careful"
    p = only(five("CHB", stops=9), ["FWD", "MID"])
    assert p["group"] == "careful" and p["compared_with"] == "MID"


def test_a_move_to_defence_helps_an_outside_midfielder_not_an_inside_one():
    def moved(cba, listed, earlier=5):
        season = 2025
        before = [row(r, "C", cba=cba, season=season) for r in range(1, earlier + 1)]
        mates = [row(r, "INT", player="mate", cba=80 - cba, season=season) for r in range(1, 6)]
        return only(before + mates + five("CHB", stops=9), listed)
    p = moved(0, ["MID"])
    assert (p["role"], p["group"], p["was"], p["compared_with"]) == ("DEF", "target", "OUT", "MID")
    assert (moved(14, ["MID"])["group"], moved(14, ["MID"])["was"]) == ("careful", "INS")     # 70% of centre bounces
    assert moved(0, ["MID"], earlier=2)["group"] == "careful"        # too few games to tell
    assert moved(0, ["MID", "FWD"])["group"] == "target"
    assert moved(0, ["FWD"])["was"] is None
    assert only(five("WL"), ["DEF"])["group"] == "careful"            # and the reverse: defence to a wing


def test_a_defender_named_in_midfield_but_taking_kick_ins_is_not_flagged():
    named_mid = five("R", stops=4)
    assert only(named_mid, ["DEF"])["role"] == "OUT"
    kicking = [replace(x, kick_ins=4 if x.player_id == "a" else 6) for x in named_mid]
    assert only(kicking, ["DEF"]) is None
    assert only(kicking, ["MID"])["kick_in_share"] == pytest.approx(0.4)


def test_only_rounds_so_far_and_enough_games_count():
    rows = five("C", cba=20)
    assert only(rows, ["FWD"], after=2) is None                # two games
    assert only(rows, ["FWD"], after=3)["games"] == 3


def test_players_who_stopped_playing_or_are_injured_are_left_out():
    rows = five("C", cba=20)
    club = lambda n: rows + [row(r, player="mate") for r in range(6, 6 + n)]            # noqa: E731
    assert only(club(2), ["FWD"], after=9) is not None
    assert only(club(3), ["FWD"], after=9) is None              # missed the club's last three
    assert only(club(2) + [row(8, player="a", tog=20)], ["FWD"], after=9) is not None    # a short game is a game
    assert find(rows, {"a": ["FWD"]}, 2026, 5, injured={"a"})["players"] == []
    # He missed the end of last season: fine before round 1, not once he misses round 1 as well.
    nxt = club(2) + [row(1, player="mate", season=2027)]
    assert only(nxt, ["FWD"], after=-1, season=2027) is not None
    assert only(nxt, ["FWD"], after=1, season=2027) is None
    assert only(rows + [row(1, player="mate", season=2027)], ["FWD"], after=1, season=2027) is not None


def test_a_shorter_window_sees_a_new_role_sooner_and_clear_centre_bounces_are_strong_alone():
    mates = [row(r, "INT", player="mate", cba=80, ruck=50) for r in range(1, 6)]
    rows = mates + [row(r, "INT", cba=0 if r < 3 else 15) for r in range(1, 6)]          # 15 of 95 / 4: 63%, from round 3
    call = lambda w: (lambda p: p and p[0]["evidence"])(find(rows, {"a": ["FWD"]}, 2026, 5, w)["players"])    # noqa: E731
    assert (call(3), call(5)) == ("strong", "possible")
    assert judge(["FWD"], None, "INS", 0.55) == ("INS", "strong")
    assert judge(["FWD"], "DEF", "INS", 0.54) == ("INS", "possible")
    assert judge(["MID"], "FWD", "INS", 0.8) is None


def test_pre_season_uses_last_season_and_new_positions():
    p = only(five("C", cba=20, points=90), ["FWD"], after=-1, season=2027)
    assert p["role"] == "INS" and p["last_round"] == 5
    board = find(five("C", cba=20, points=90), {"a": ["FWD"]}, 2027, -1)
    assert board["typical"]["FWD"] == 90 and board["typical"]["RUC"] is None


def test_check_update_labels_each_position_added():
    rows = five("C", cba=20)
    def check(after, rounds=(3, 4, 5), held=("FWD",), **kw):    # noqa: E306
        return check_update(rows, {"a": list(held)} if held else {}, {"a": after}, 2026, list(rounds), **kw)
    got = check(["MID", "FWD"])
    assert [(g["position"], g["call"], g["role"], g["flagged_round"]) for g in got["gained"]] == [("MID", "strong", "INS", 5)]
    assert [c["hit"] for c in got["calls"]] == [True]
    # On the injury list by the last board: flagged earlier, and not one of its calls.
    got = check(["MID", "FWD"], injured={5: {"a"}})
    assert [(g["call"], g["flagged_round"]) for g in got["gained"]] == [("earlier", 4)] and got["calls"] == []
    # Given another position: missed, and our call wasn't given.
    got = check(["DEF", "FWD"])
    assert [(g["position"], g["call"], g["flagged_round"]) for g in got["gained"]] == [("DEF", "missed", None)]
    assert [c["hit"] for c in got["calls"]] == [False]
    assert [g["call"] for g in check(["DEF", "MID", "FWD"])["gained"]] == ["missed", "strong"]      # two at once
    assert check(["FWD"])["gained"] == []
    got = check(["MID", "FWD"], held=None)["gained"]
    assert [(g["position"], g["call"], g["before"]) for g in got] == [(None, "unlisted", [])]


@pytest.fixture
def positions_client(client, test_url):
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("INSERT INTO players (id, given_name, surname) VALUES ('s1', 'Errol', 'Gulden')")
            cur.execute("INSERT INTO fantasy_positions (season, from_round, player_id, positions, fallback) VALUES "
                        "(2026, 0, 's1', '{FWD}', false), (2027, 1, 's1', '{FWD}', false)")
            cur.execute("INSERT INTO club_lists (season, team_id, player_id) VALUES (2027, 2, 's1')")
            for i, r in enumerate((3, 4, 5)):
                cur.execute("INSERT INTO matches (id, afltables_game, season, round_number, round_code, is_final, date, venue_id, "
                            "home_team_id, away_team_id, home_goals, home_behinds, away_goals, away_behinds) VALUES "
                            "(%s, %s, 2026, %s, 'x', false, %s, 1, 1, 2, 10, 10, 9, 9)", (f"m{r}", 90 + i, r, date(2026, 4, r)))
                cur.execute("INSERT INTO player_matches (match_id, player_id, team_id, position, time_on_ground, fantasy_points, "
                            "centre_bounce_attendances, ruck_contests, intercepts, spoils, goals, behinds) VALUES "
                            "(%s, 's1', 1, 'C', 80, 100, 20, 0, 1, 0, 0, 0)", (f"m{r}",))
    finally:
        conn.close()
    return client


def test_api(positions_client):
    seasons = positions_client.get("/api/fantasy/out-of-position/seasons").json()
    assert seasons == [{"season": 2027, "rounds": [-1], "updates": []},
                       {"season": 2026, "rounds": [-1, 3, 4, 5], "updates": []}]
    body = positions_client.get("/api/fantasy/out-of-position").json()
    assert (body["season"], body["round"]) == (2027, -1)
    assert [(p["name"], p["team"], p["role"]) for p in body["players"]] == [("Errol Gulden", "Geelong", "INS")]   # his new club
    assert positions_client.get("/api/fantasy/out-of-position?season=2026").json()["players"][0]["team"] == "Sydney"
    assert body["players"][0]["reason"] is None
    assert positions_client.get("/api/fantasy/out-of-position?season=2026&round=4").json()["players"] == []       # two games
    assert positions_client.get("/api/fantasy/out-of-position?season=2026&round=9").status_code == 404
    assert positions_client.get("/api/fantasy/out-of-position?season=2019").status_code == 404


def test_api_windows_and_the_injury_list(positions_client, test_url):
    url = "/api/fantasy/out-of-position?season=2026&round=4"
    assert positions_client.get(url + "&window=3").json()["window"] == 3
    assert positions_client.get(url + "&window=4").status_code == 422
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("INSERT INTO injury_reports (season, updated_date, player_id, team_id, injury, estimated_return, kind, "
                        "source) VALUES (2027, CURRENT_DATE - 1, 's1', 2, 'Knee', 'Season', 'season', 'live')")
    finally:
        conn.close()
    assert positions_client.get("/api/fantasy/out-of-position").json()["players"] == []
    assert positions_client.get("/api/fantasy/out-of-position?season=2026").json()["players"] != []


def test_api_updates(positions_client, test_url):
    url = "/api/fantasy/out-of-position/updates"
    assert positions_client.get(url).status_code == 404          # pre-season positions aren't an update
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("INSERT INTO fantasy_positions (season, from_round, player_id, positions, fallback) VALUES "
                        "(2026, 6, 's1', '{MID,FWD}', false)")
            cur.execute("INSERT INTO club_lists (season, team_id, player_id) VALUES (2026, 1, 's1')")
    finally:
        conn.close()
    assert positions_client.get("/api/fantasy/out-of-position/seasons").json()[1]["updates"] == [5]
    body = positions_client.get(url).json()                      # the latest season with an update
    assert (body["season"], body["window"]) == (2026, 5)
    assert body["updates"] == [{"after_round": 5, "not_given": 0, "gained": [{
        "player_id": "s1", "name": "Errol Gulden", "team": "Sydney", "before": ["FWD"], "after": ["MID", "FWD"],
        "position": "MID", "call": "strong", "role": "INS", "flagged_round": 5, "reason": None, "swap": None}]}]
    assert positions_client.get(url + "?season=2027").status_code == 404
    assert positions_client.get(url + "?window=4").status_code == 422


def test_api_empty(empty_client):
    assert empty_client.get("/api/fantasy/out-of-position/updates").status_code == 404
    assert empty_client.get("/api/fantasy/out-of-position/seasons").json() == []
    assert empty_client.get("/api/fantasy/out-of-position").status_code == 404
