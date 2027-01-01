from datetime import datetime, timedelta, timezone

import psycopg2
import pytest

from app.classic import ClassicRow
from app.classic_squad import RoundGames, build_squad, rounds_left
from tests.test_classic_api import classic_client  # noqa: F401  (fixture)
from tests.test_fantasy_api import fantasy_client  # noqa: F401  (fixture)

NOW = datetime(2027, 4, 1, tzinfo=timezone.utc)
CLUBS = {f"t{i}" for i in range(18)}
GAMES = [RoundGames(r, NOW + timedelta(days=7 * (r - 3) + 1), CLUBS - ({"t1"} if r == 5 else set()))
         for r in range(1, 12)]


def row(player, team="t1", positions=("MID",), priced_at=50.0):
    return ClassicRow(player, player, team, list(positions), 500_000, None, priced_at, 40.0, 60.0, 18.0)


def squad(rows, **over):
    args = {"projected": {}, "named": {}, "recent": {}, "prices": {}, "magic": {}, **over}
    return build_squad(rows, rounds_left(GAMES, 2, NOW), **args)


def test_a_round_under_way_is_left_out():
    assert [g.round for g in rounds_left(GAMES, 2, NOW)] == list(range(3, 12))
    assert [g.round for g in rounds_left(GAMES, 2, NOW + timedelta(days=2))] == list(range(4, 12))
    assert [g.round for g in rounds_left(GAMES, -1, NOW - timedelta(days=60))] == list(range(1, 12))


def test_games_byes_and_a_round_he_has_no_projection_for():
    board = squad([row("a")], projected={"a": {3: (0.91234, 80.16), 4: (0.8, 70.0), 5: (0.0, None)}})
    assert board["rounds"] == list(range(3, 12)) and board["bye_rounds"] == [5]
    assert board["players"][0]["games"][:4] == [(0.912, 80.2), (0.8, 70.0), None, (0.0, 0.0)]


def test_a_team_sheet_sets_the_next_rounds_chance_for_its_club_only():
    projected = {p: {3: (0.6, 80.0), 4: (0.6, 80.0)} for p in "abc"}
    board = squad([row("a"), row("b"), row("c", "t2")], projected=projected, named={"t1": {"a": 1.0}})
    assert board["sheets"] == ["t1"]
    assert [p["games"][:2] for p in board["players"]] == [
        [(1.0, 80.0), (0.6, 80.0)], [(0.0, 80.0), (0.6, 80.0)], [(0.6, 80.0), (0.6, 80.0)]]


def test_gains_cover_six_rounds_and_go_when_price_figures_are_off():
    prices = {"a": {r: 500_000 + 10_000 * r + 0.4 for r in range(3, 12)}}
    board = squad([row("a")], prices=prices, magic={r: 10_000.0 + r for r in range(0, 12)})
    assert board["ahead"] == 8 and board["players"][0]["gain"] == 80_000 and board["magic"] == 10_000
    assert board["magic_ahead"][0] == 10_003 and len(board["magic_ahead"]) == 9
    off = squad([row("a", priced_at=None)])
    assert (off["ahead"], off["magic"], off["magic_ahead"], off["players"][0]["gain"]) == (None, None, [], None)


def test_magic_ahead_is_only_served_with_every_round():
    prices = {"a": {r: 500_000 for r in range(3, 12)}}
    magic = {r: 10_000.0 for r in range(3, 12) if r != 7}
    assert squad([row("a")], prices=prices, magic=magic)["magic_ahead"] == []


def test_a_named_player_with_no_projection_keeps_his_sheet_chance():
    board = squad([row("a"), row("b")], named={"t1": {"a": 1.0}})
    assert [p["games"][:2] for p in board["players"]] == [[(1.0, 0.0), (0.0, 0.0)], [(0.0, 0.0), (0.0, 0.0)]]


def test_a_player_without_a_position_is_left_out():
    assert squad([row("a", positions=())])["players"] == []


SQUAD = """
UPDATE fixtures SET start_time = now() + interval '9 days' WHERE id = 'F27-2';
INSERT INTO fixtures (id, season, round_number, round_name, is_final, start_time, time_confirmed, local_date,
                      home_team_id, away_team_id) VALUES
  ('F27-3', 2027, 3, 'Round 3', false, now() + interval '16 days', true, '2027-04-01', 2, 1);
INSERT INTO fantasy_classic_magic (season, after_round, round, magic) VALUES (2027, 1, 2, 10500), (2027, 1, 3, 10400),
  (2027, -1, 2, 1);
"""


@pytest.fixture
def squad_client(classic_client, test_url):  # noqa: F811
    _run(test_url, SQUAD)
    return classic_client


def _run(url, sql):
    conn = psycopg2.connect(url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute(sql)
    finally:
        conn.close()


def test_the_board(squad_client):
    body = squad_client.get("/api/fantasy/classic/squad").json()
    assert (body["season"], body["round"], body["rounds"], body["ahead"]) == (2027, 1, [2, 3], 4)
    assert body["rules"]["cap"] == 18_400_000 and body["rules"]["bye_best"] == 18
    assert body["rules"]["squad"]["MID"] == 10 and body["rules"]["bye_rounds"] == [2, 3]
    assert body["magic"] == pytest.approx(1_112_000 / 105) and body["magic_ahead"] == [10_500, 10_400]
    assert body["sheets"] == []
    one = {p["player_id"]: p for p in body["players"]}["p1"]
    # Sydney has no Round 2 game in this world: a bye.
    assert one["games"] == [None, [0.9, 107.0]] and one["recent"] == [120.0] and one["gain"] == 8_400


def test_a_sheet_reaches_the_next_round(squad_client, test_url):
    _run(test_url, "INSERT INTO fantasy_named_chances VALUES (2027, 2, 'p2', 2, 1.0); INSERT INTO "
                   "fantasy_round_projections (season, round, player_id, team_id, chance_of_playing, expected_score) "
                   "VALUES (2027, 2, 'p2', 2, 0.4, 99.0)")
    body = squad_client.get("/api/fantasy/classic/squad").json()
    assert body["sheets"] == ["Geelong"]
    assert {p["player_id"]: p for p in body["players"]}["p2"]["games"][0] == [1.0, 99.0]


def test_price_figures_go_when_the_prices_are_for_another_round(squad_client, test_url):
    _run(test_url, "INSERT INTO fantasy_classic_prices (season, round, player_id, price, fetched_at) "
                   "VALUES (2027, 3, 'p1', 1200000, now())")
    body = squad_client.get("/api/fantasy/classic/squad").json()
    assert (body["magic"], body["ahead"], body["magic_ahead"]) == (None, None, [])
    assert body["players"][0]["gain"] is None and body["players"][0]["price"] == 1_200_000


def test_ownership_is_never_served(squad_client):
    text = squad_client.get("/api/fantasy/classic/squad").text
    assert "own" not in text.lower() and "0.731" not in text and "0.222" not in text


def test_no_prices_is_a_404(fantasy_client):  # noqa: F811
    assert fantasy_client.get("/api/fantasy/classic/squad").status_code == 404


def test_only_the_next_rounds_sheet_counts(squad_client, test_url):
    _run(test_url, "INSERT INTO fantasy_named_chances VALUES (2027, 2, 'p2', 2, 1.0), (2027, 3, 'p1', 1, 0.5)")
    body = squad_client.get("/api/fantasy/classic/squad").json()
    assert body["sheets"] == ["Geelong"]
    assert {p["player_id"]: p for p in body["players"]}["p1"]["games"][1] == [0.9, 107.0]


# p1 has 120 from 2027 Round 1 already: four later rounds, a later final and last season's game.
MORE_GAMES = """
INSERT INTO matches (id, afltables_game, season, round_number, round_code, is_final, date, venue_id, home_team_id,
                     away_team_id, home_goals, home_behinds, away_goals, away_behinds)
SELECT 'r' || n, 100 + n, 2027, n, 'R' || n, false, date '2027-03-17' + 7 * n, 1, 1, 2, 1, 1, 1, 1
FROM generate_series(2, 5) n
UNION ALL SELECT 'final', 200, 2027, 25, 'QF', true, date '2027-09-05', 1, 1, 2, 1, 1, 1, 1;
INSERT INTO player_matches (match_id, player_id, team_id, fantasy_points) VALUES ('r2', 'p1', 1, 82),
  ('r3', 'p1', 1, 83), ('r4', 'p1', 1, 84), ('r5', 'p1', 1, 85), ('final', 'p1', 1, 150), ('afltables-1', 'p1', 1, 60);
"""


def test_recent_is_this_seasons_last_four_home_and_away_scores(squad_client, test_url):
    _run(test_url, MORE_GAMES)
    players = {p["player_id"]: p for p in squad_client.get("/api/fantasy/classic/squad").json()["players"]}
    assert players["p1"]["recent"] == [85.0, 84.0, 83.0, 82.0]
    assert players["p2"]["recent"] == []                                      # only last season's games


def test_a_season_without_rules_is_a_404(squad_client, monkeypatch):
    monkeypatch.setattr("app.main.SQUAD_RULES", {})
    assert squad_client.get("/api/fantasy/classic/squad").status_code == 404
