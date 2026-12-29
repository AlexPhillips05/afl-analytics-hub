from datetime import date

import psycopg2
import pytest

from app.with_without import Appearance, ClubGames, ClubRow, compare, first_season, list_players


def row(player, n, points, tog=80, season=2026, cba=0, kick_ins=0, ruck=0):
    return ClubRow(player, player.upper(), f"m{season}-{n}", season, n, date(season, 4, n), "Geelong", tog, points, cba,
                   kick_ins, ruck)


# x plays games 2-4 of 6; a and b play all of them, so game 1 (before x's first) counts for neither side.
WORLD = ([row("x", n, 100, cba=20) for n in (2, 3, 4)]
         + [row("a", n, 60 if n < 5 else 90, cba=10 if n < 5 else 30) for n in range(1, 7)]
         + [row("b", n, 50, cba=10) for n in range(1, 7)])


def board(rows, view="benefits", player="x", back="2", listed=None, recent=None):
    games = ClubGames(rows)
    return compare(games, view, player, back, "Sydney", listed or {}, recent if recent is not None else set(games.names))


def test_games_with_and_without_start_at_his_first():
    a, b = board(WORLD)
    assert (a["name"], a["together"]["games"], a["without"]["games"]) == ("A", 3, 2)
    assert (a["together"]["avg"], a["without"]["avg"], a["diff"]) == (60, 90, 30)
    assert a["likely"] == pytest.approx(30 * 2 / 52)
    assert a["together"]["cba_share"] == pytest.approx(1) and a["without"]["cba_share"] == pytest.approx(3)   # 10 and 30 of 40 / 4
    assert b["diff"] == 0
    assert [(g["season"], g["round"], g["opponent"], g["fantasy"]) for g in a["without_games"]] == [
        (2026, "R6", "Geelong", 90), (2026, "R5", "Geelong", 90)]


def test_the_shrink_follows_the_look_back():
    assert [board(WORLD, back=b)[0]["likely"] for b in ("1", "2", "3", "all")] == [
        pytest.approx(60 / d) for d in (102, 52, 72, 102)]


def test_both_views_agree_on_a_pair():
    mine = next(r for r in board(WORLD, view="player", player="a") if r["player_id"] == "x")
    theirs = next(r for r in board(WORLD) if r["player_id"] == "a")
    assert {k: v for k, v in mine.items() if k not in ("player_id", "name")} == {
        k: v for k, v in theirs.items() if k not in ("player_id", "name")}


def test_half_a_game_counts_as_missed_for_either_player():
    hurt = [row("x", 5, 20, tog=49)] + WORLD
    assert board(hurt)[0]["without"]["games"] == 2                       # x went off in game 5: still a game without him
    short = [r for r in WORLD if not (r.player_id == "a" and r.round == 5)] + [row("a", 5, 90, tog=49)]
    assert [r["player_id"] for r in board(short)] == ["b"]               # a has one game without him left


def test_a_teammate_hurt_early_still_counts_towards_the_club_total():
    rows = WORLD + [row("c", n, 5, tog=10, cba=40) for n in range(1, 7)]
    assert board(rows)[0]["together"]["cba_share"] == pytest.approx(0.5)      # 10 of (20 + 10 + 10 + 40) / 4


def test_too_few_games_together_or_apart():
    assert board([r for r in WORLD if r.round != 6]) == []
    assert board([r for r in WORLD if r.round != 2 or r.player_id != "x"]) == []


def test_a_share_is_missing_when_the_club_total_is_zero():
    a = board(WORLD)[0]
    assert a["together"]["kick_in_share"] is None and a["without_games"][0]["ruck_share"] is None


def test_teammates_who_left_cannot_benefit_but_can_be_missing():
    listed = {"x": "Carlton", "a": "Carlton", "b": "Sydney"}
    assert [r["player_id"] for r in board(WORLD, listed=listed)] == ["b"]
    assert [(r["player_id"], r["left"], r["now"]) for r in board(WORLD, view="player", player="b", listed=listed)] == [
        ("x", True, "Carlton")]
    assert board(WORLD, view="player", player="b", listed={"b": "Sydney"})[0]["now"] is None      # on nobody's list
    assert board(WORLD, view="player", player="b", recent={"a", "b"}) == []    # x hasn't played this season or last


def test_only_the_latest_twenty_games_are_listed():
    rows = [row("x", n, 100) for n in (1, 2, 3)] + [row("a", n, 60) for n in range(1, 29)]
    a = board(rows)[0]
    assert a["without"]["games"] == 25 and len(a["without_games"]) == 20 and a["without_games"][0]["round"] == "R28"


def test_missed_by():
    games = ClubGames(WORLD)
    assert (games.missed_by("x"), games.missed_by("a"), games.missed_by("nobody")) == (2, 0, None)


def test_look_back_starts():
    assert [first_season(2026, b) for b in ("1", "2", "3", "all")] == [2026, 2025, 2024, 2021]
    assert first_season(2021, "3") == 2021


def app_(player, team, n, points=50):
    return Appearance(player, player.upper(), team, f"{team}-{n}", date(2026, 4, n), points)


def test_players_are_at_the_club_they_last_played_for():
    rows = [app_("t", "Carlton", 1, 10), app_("t", "Sydney", 3, 80), app_("s", "Sydney", 2), app_("s", "Sydney", 4),
            app_("s", "Sydney", 3)]
    s, t = list_players(rows, {"s": "Sydney", "t": "Carlton"})
    assert t == {"player_id": "t", "name": "T", "team": "Sydney", "games": 1, "missed": 1, "avg": 80, "left": True,
                 "now": "Carlton"}
    assert (s["games"], s["missed"], s["left"]) == (3, 0, False)
    assert not any(p["left"] for p in list_players(rows, {}))


@pytest.fixture
def ww_client(client, test_url):
    """Sydney in 2026: s1 plays rounds 3-5 of 3-7, s2 all of them."""
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("INSERT INTO players (id, given_name, surname) VALUES ('s1', 'Errol', 'Gulden'), "
                        "('s2', 'Isaac', 'Heeney')")
            cur.execute("INSERT INTO club_lists (season, player_id, team_id) VALUES (2027, 's1', 1), (2027, 's2', 1)")
            for i, r in enumerate(range(3, 8)):
                cur.execute("INSERT INTO matches (id, afltables_game, season, round_number, round_code, is_final, date, "
                            "venue_id, home_team_id, away_team_id, home_goals, home_behinds, away_goals, away_behinds) VALUES "
                            "(%s, %s, 2026, %s, 'x', false, %s, 1, 1, 2, 10, 10, 9, 9)", (f"m{r}", 90 + i, r, date(2026, 4, r)))
                for pid in ("s1", "s2") if r < 6 else ("s2",):
                    cur.execute("INSERT INTO player_matches (match_id, player_id, team_id, position, time_on_ground, "
                                "fantasy_points, centre_bounce_attendances) VALUES (%s, %s, 1, 'C', 80, %s, 20)",
                                (f"m{r}", pid, 80 if r < 6 else 100))
    finally:
        conn.close()
    return client


def test_api(ww_client):
    listing = ww_client.get("/api/fantasy/with-without/players").json()
    assert listing["season"] == 2026
    assert [(p["name"], p["games"], p["missed"]) for p in listing["players"]] == [("Errol Gulden", 3, 2), ("Isaac Heeney", 5, 0)]
    body = ww_client.get("/api/fantasy/with-without?player=s1").json()
    assert (body["view"], body["back"], body["first_season"], body["season"], body["missed"]) == ("benefits", "2", 2025, 2026, 2)
    (heeney,) = body["rows"]
    assert (heeney["name"], heeney["diff"], heeney["positions"]) == ("Isaac Heeney", 20, [])
    assert heeney["without_games"][0]["opponent"] == "Geelong"
    other = ww_client.get("/api/fantasy/with-without?player=s2&view=player&back=1").json()
    assert [r["name"] for r in other["rows"]] == ["Errol Gulden"] and other["first_season"] == 2026


def test_api_finals_dont_count_and_positions_are_the_latest(ww_client, test_url):
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("INSERT INTO fantasy_positions (season, player_id, from_round, positions, fallback) VALUES "
                        "(2027, 's2', 0, '{MID}', false), (2027, 's2', 6, '{MID,FWD}', false)")
            cur.execute("UPDATE matches SET is_final = true WHERE id = 'm3'")
    finally:
        conn.close()
    assert ww_client.get("/api/fantasy/with-without?player=s1").json()["rows"] == []          # two games together
    (gulden,) = [p for p in ww_client.get("/api/fantasy/with-without/players").json()["players"] if p["player_id"] == "s1"]
    assert gulden["games"] == 2
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("UPDATE matches SET is_final = false WHERE id = 'm3'")
    finally:
        conn.close()
    assert ww_client.get("/api/fantasy/with-without?player=s1").json()["rows"][0]["positions"] == ["MID", "FWD"]


def test_api_a_former_player_keeps_his_last_afl_fantasy_positions(ww_client, test_url):
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("INSERT INTO fantasy_positions (season, player_id, from_round, positions, fallback) VALUES "
                        "(2025, 's1', 0, '{DEF}', false), (2026, 's1', 0, '{DEF}', false), (2026, 's1', 6, '{DEF,MID}', false), "
                        "(2027, 's1', 0, '{RUC}', true)")
            cur.execute("DELETE FROM club_lists WHERE player_id = 's1'")
    finally:
        conn.close()
    (gulden,) = ww_client.get("/api/fantasy/with-without?player=s2&view=player").json()["rows"]
    assert (gulden["left"], gulden["now"], gulden["positions"]) == (True, None, ["DEF", "MID"])


def test_api_a_teammate_who_has_played_elsewhere_since_can_still_be_missing(ww_client, test_url):
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("UPDATE club_lists SET team_id = 2 WHERE player_id = 's1'")
            cur.execute("INSERT INTO player_matches (match_id, player_id, team_id, position, time_on_ground, fantasy_points) "
                        "VALUES ('m7', 's1', 2, 'C', 80, 90)")
    finally:
        conn.close()
    (gulden,) = ww_client.get("/api/fantasy/with-without?player=s2&view=player").json()["rows"]
    assert (gulden["name"], gulden["left"], gulden["without"]["games"]) == ("Errol Gulden", True, 2)
    moved = ww_client.get("/api/fantasy/with-without?player=s1").json()
    assert (moved["player"]["team"], moved["rows"]) == ("Geelong", [])


def test_api_validation(ww_client):
    assert ww_client.get("/api/fantasy/with-without?player=s1&view=x").status_code == 422
    assert ww_client.get("/api/fantasy/with-without?player=s1&back=4").status_code == 422
    assert ww_client.get("/api/fantasy/with-without").status_code == 422          # no player: the page asks for one
    assert ww_client.get("/api/fantasy/with-without?player=nobody").status_code == 404


def test_api_empty(empty_client):
    assert empty_client.get("/api/fantasy/with-without?player=s1").status_code == 404
    assert empty_client.get("/api/fantasy/with-without/players").status_code == 404
