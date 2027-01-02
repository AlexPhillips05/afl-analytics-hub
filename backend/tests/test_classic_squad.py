from datetime import datetime, timedelta, timezone

import psycopg2
import pytest

from app.classic import ClassicRow
from app.classic_squad import (RULES, RoundGames, build_past, build_squad, rounds_gone, rounds_left,
                               season_averages, trades_for)
from tests.test_classic_api import classic_client  # noqa: F401  (fixture)
from tests.test_fantasy_api import fantasy_client  # noqa: F401  (fixture)

NOW = datetime(2027, 4, 1, tzinfo=timezone.utc)
PAIRS = [(f"t{i}", f"t{i + 1}") for i in range(0, 18, 2)]      # (home, away); t0 v t1 is off in Round 5


def bounce(r):
    return NOW + timedelta(days=7 * (r - 3) + 1)


GAMES = [RoundGames(r, bounce(r), [(h, a, bounce(r)) for h, a in (PAIRS[1:] if r == 5 else PAIRS)])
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


def test_fixtures_give_each_clubs_opponent_per_round():
    one, two, three, four = (NOW + timedelta(days=d) for d in (1, 8, 9, 15))
    games = [RoundGames(3, one, [("t1", "t2", one)]),
             RoundGames(4, two, [("t3", "t1", two), ("t1", "t2", three)]),      # t1 twice: its first counts
             RoundGames(5, four, [("t2", "t3", four)])]
    board = build_squad([row("a")], games, {}, {}, {}, {}, {})
    assert board["fixtures"]["t1"] == [{"opponent": "t2", "home": True, "start": one},
                                       {"opponent": "t3", "home": False, "start": two}, None]
    assert board["fixtures"]["t2"] == [{"opponent": "t1", "home": False, "start": one},
                                       {"opponent": "t1", "home": False, "start": three},
                                       {"opponent": "t3", "home": True, "start": four}]


def test_a_club_with_no_game_left_still_has_its_byes():
    games = [RoundGames(3, bounce(3), [("t2", "t3", bounce(3))])]
    assert build_squad([row("a")], games, {}, {}, {}, {}, {})["fixtures"]["t1"] == [None]


def test_trades_two_a_round_three_in_the_mid_season_byes_and_51_in_all():
    rules = RULES[2027]["trades"]
    assert trades_for([1, 2, 10, 11, 15, 16], rules) == [0, 2, 2, 3, 3, 2]
    assert sum(trades_for(range(1, 25), rules)) == 51


def test_a_team_sheet_sets_the_next_rounds_chance_for_its_club_only():
    projected = {p: {3: (0.6, 80.0), 4: (0.6, 80.0)} for p in "abc"}
    board = squad([row("a"), row("b"), row("c", "t2")], projected=projected, named={3: {"t1": {"a": 1.0}}},
                  sheets={"t1"})
    assert board["sheets"] == ["t1"]
    assert [p["games"][:2] for p in board["players"]] == [
        [(1.0, 80.0), (0.6, 80.0)], [(0.0, 80.0), (0.6, 80.0)], [(0.6, 80.0), (0.6, 80.0)]]


def test_a_sheet_reaches_the_weeks_after_it_too():
    projected = {p: {3: (0.6, 80.0), 4: (0.6, 80.0), 5: (0.6, 80.0)} for p in "ab"}
    board = squad([row("a"), row("b")], projected=projected, named={3: {"t1": {"a": 1.0}}, 4: {"t1": {"a": 0.9}}},
                  sheets={"t1"})
    assert [[g and g[0] for g in p["games"][:3]] for p in board["players"]] == [[1.0, 0.9, None], [0.0, 0.6, None]]


def test_while_a_round_is_under_way_its_sheet_still_says_who_plays_next_week():
    board = squad([row("a"), row("b")], projected={"b": {3: (0.6, 80.0)}}, named={3: {"t1": {"a": 0.9}}})
    assert board["sheets"] == [] and [p["games"][0][0] for p in board["players"]] == [0.9, 0.6]


def test_gains_cover_six_rounds_and_go_when_price_figures_are_off():
    prices = {"a": {r: 500_000 + 10_000 * r + 0.4 for r in range(3, 12)}}
    board = squad([row("a")], prices=prices, magic={r: 10_000.0 + r for r in range(0, 12)})
    assert board["ahead"] == 8 and board["players"][0]["gain"] == 80_000 and board["magic"] == 10_000
    assert board["magic_ahead"][0] == 10_003 and len(board["magic_ahead"]) == 9
    assert board["players"][0]["gains"] == [30_000, 40_000, 50_000, 60_000, 70_000, 80_000]
    off = squad([row("a", priced_at=None)])
    assert off["players"][0]["gains"] == []
    assert (off["ahead"], off["magic"], off["magic_ahead"], off["players"][0]["gain"]) == (None, None, [], None)


def test_magic_ahead_is_only_served_with_every_round():
    prices = {"a": {r: 500_000 for r in range(3, 12)}}
    magic = {r: 10_000.0 for r in range(3, 12) if r != 7}
    assert squad([row("a")], prices=prices, magic=magic)["magic_ahead"] == []


def test_a_named_player_with_no_projection_keeps_his_sheet_chance():
    board = squad([row("a"), row("b")], named={3: {"t1": {"a": 1.0}}}, sheets={"t1"})
    assert [p["games"][:2] for p in board["players"]] == [[(1.0, 0.0), (0.0, 0.0)], [(0.0, 0.0), (0.0, 0.0)]]


def test_a_player_without_a_position_is_left_out():
    assert squad([row("a", positions=())])["players"] == []


def test_rounds_gone_include_one_under_way():
    assert [g.round for g in rounds_gone(GAMES, rounds_left(GAMES, 2, NOW))] == [1, 2]
    under_way = NOW + timedelta(days=2)
    assert [g.round for g in rounds_gone(GAMES, rounds_left(GAMES, 2, under_way))] == [1, 2, 3]
    assert rounds_gone(GAMES, rounds_left(GAMES, -1, NOW - timedelta(days=60))) == []


def test_a_round_gone_has_its_price_the_real_change_what_we_projected_the_score_and_his_time_on_ground():
    gone = [g for g in GAMES if g.round in (4, 5)]
    board, players = build_past(gone, ["a", "b"], {4: {"a": 90.26}}, {4: {"a": 101.0, "b": 50.0}},
                                {4: {"a": 500_000}, 5: {"a": 512_000, "b": 300_000}}, {4: {"a": 81.0, "b": 34.0}})
    assert board["rounds"] == [{"round": 4, "bye": False, "scored": True}, {"round": 5, "bye": True, "scored": False}]
    assert board["fixtures"]["t1"] == [{"opponent": "t0", "home": False, "start": bounce(4)}, None]
    assert players == {"a": [(500_000, 12_000, 90.3, 101.0, 81.0), (512_000, None, None, None, None)],
                       "b": [(None, None, None, 50.0, 34.0), (300_000, None, None, None, None)]}


def test_averages_are_last_seasons_until_this_one_has_scores():
    assert season_averages({2026: {"a": 80.0}}, 2027) == (2026, {"a": 80.0})
    assert season_averages({2026: {"a": 80.0}, 2027: {"b": 70.0}}, 2027) == (2027, {"b": 70.0})
    assert season_averages({}, 2027) == (2026, {})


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
    assert one["last_change"] == 12_000 and len(one["gains"]) == 2
    assert body["trades"] == [2, 2] and "trades" not in body["rules"]
    bye, away = body["fixtures"][one["team"]]
    assert bye is None and away == {"opponent": "Geelong", "home": False, "start": away["start"]}
    assert body["fixtures"]["Geelong"][1] == {"opponent": one["team"], "home": True, "start": away["start"]}
    assert away["start"] > body["next_start"]                       # Round 3, a week after Round 2


def test_the_round_gone(squad_client, test_url):
    _run(test_url, "UPDATE fixtures SET match_id = 'afltables-3' WHERE season = 2027 AND round_number = 1 "
                   "AND id = (SELECT min(id) FROM fixtures WHERE season = 2027 AND round_number = 1);"
                   "UPDATE player_matches SET time_on_ground = 80 WHERE match_id = 'afltables-3'")
    body = squad_client.get("/api/fantasy/classic/squad").json()
    assert [(r["round"], r["scored"]) for r in body["past"]["rounds"]] == [(1, True)]
    assert body["next_start"] is not None and body["avg_season"] == 2027
    players = {p["player_id"]: p for p in body["players"]}
    assert players["p1"]["past"] == [[1_100_000, 12_000, None, 120.0, 80.0]]
    assert players["p2"]["past"] == [[None, None, 101.0, None, None]]
    assert (players["p1"]["season_avg"], players["p2"]["season_avg"]) == (120.0, None)
    assert players["p1"]["breakeven"] == 97.4


def test_a_sheet_reaches_the_next_round(squad_client, test_url):
    _run(test_url, "INSERT INTO fantasy_named_chances VALUES (2027, 2, 'p2', 2, 1.0, 2); INSERT INTO "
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


def test_ownership_is_served(squad_client):
    players = squad_client.get("/api/fantasy/classic/squad").json()["players"]
    assert {p["player_id"]: p["owned"] for p in players}["p1"] == 0.731


def test_no_prices_is_a_404(fantasy_client):  # noqa: F811
    assert fantasy_client.get("/api/fantasy/classic/squad").status_code == 404


def test_only_the_next_rounds_sheet_counts(squad_client, test_url):
    _run(test_url, "INSERT INTO fantasy_named_chances VALUES (2027, 2, 'p2', 2, 1.0, 2), "
                   "(2027, 3, 'p1', 1, 0.5, 3)")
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


def _chances(client, round_index):
    body = client.get("/api/fantasy/classic/squad").json()
    return body, {p["player_id"]: p["games"][round_index] for p in body["players"]}


PROJECTED = """
INSERT INTO fantasy_round_projections (season, round, player_id, team_id, chance_of_playing, expected_score)
VALUES (2027, 2, 'p2', 2, 0.4, 99.0), (2027, 3, 'p2', 2, 0.5, 98.0)
ON CONFLICT (season, round, player_id) DO UPDATE SET chance_of_playing = EXCLUDED.chance_of_playing,
  expected_score = EXCLUDED.expected_score;
"""


def test_a_sheets_later_weeks_are_ignored_once_its_round_is_in_the_projection(squad_client, test_url):
    # The projection is after Round 1: what Round 1's sheet said about Rounds 2 and 3 is out of date.
    _run(test_url, PROJECTED + "INSERT INTO fantasy_named_chances VALUES (2027, 1, 'p2', 2, 1.0, 1), "
                               "(2027, 2, 'p2', 2, 0.9, 1), (2027, 3, 'p2', 2, 0.9, 1)")
    body, games = _chances(squad_client, 0)
    assert body["sheets"] == [] and games["p2"] == [0.4, 99.0]
    assert _chances(squad_client, 1)[1]["p2"] == [0.5, 98.0]


def test_a_sheets_later_weeks_are_served_and_arent_a_sheet(squad_client, test_url):
    _run(test_url, PROJECTED + "INSERT INTO fantasy_named_chances VALUES (2027, 3, 'p2', 2, 0.2, 2)")
    body, games = _chances(squad_client, 1)
    assert body["sheets"] == [] and games["p2"] == [0.2, 98.0]


def test_with_the_sheets_round_under_way_next_week_keeps_its_chance(squad_client, test_url):
    # Round 2 has started and the projection is still the one after Round 1: Round 3 is next, without a sheet of its own.
    _run(test_url, PROJECTED + "UPDATE fixtures SET start_time = now() - interval '1 hour' WHERE id = 'F27-2';"
                               "INSERT INTO fantasy_named_chances VALUES (2027, 2, 'p2', 2, 0.0, 2), "
                               "(2027, 3, 'p2', 2, 0.2, 2)")
    body, games = _chances(squad_client, 0)
    assert body["rounds"] == [3] and body["sheets"] == [] and games["p2"] == [0.2, 98.0]
    # Its own sheet then replaces that.
    _run(test_url, "UPDATE fantasy_named_chances SET chance = 1, sheet_round = 3 WHERE round = 3")
    body, games = _chances(squad_client, 0)
    assert body["sheets"] == ["Geelong"] and games["p2"] == [1.0, 98.0]
