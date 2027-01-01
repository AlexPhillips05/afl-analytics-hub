import numpy as np
import pandas as pd
import pytest

from fantasy_classic.past import (bye_rounds, carried_prices, naive_rounds, plain_rounds, priced_games,
                                  real_point_magic, rebuilt_prices, season_rules, solver_players, trades_by_round,
                                  with_prices)

NAN = float("nan")


def test_rebuilt_prices_follow_the_formula_and_keep_the_total():
    start = {"a": 1_000_000, "b": 500_000, "c": 300_000}
    prices, magic = rebuilt_prices(start, {"a": {1: 100.0, 2: 100.0}, "b": {1: 80.0}})
    assert prices[1] == start and sorted(prices) == [1, 2, 3]
    assert prices[2]["a"] < 1_000_000 and prices[2]["b"] > 500_000               # 100 isn't worth twice 80
    assert prices[2]["a"] + prices[2]["b"] == pytest.approx(1_500_000, abs=1000)
    assert prices[3]["b"] == prices[2]["b"] and prices[3]["c"] == 300_000         # didn't play: kept
    assert magic[1] == pytest.approx(1_500_000 / 180)


def test_an_opening_round_game_moves_the_price_after_round_1():
    prices, _ = rebuilt_prices({"a": 500_000, "b": 500_000}, {"a": {0: 90.0, 1: 60.0}, "b": {0: 50.0, 1: 60.0}})
    assert sorted(prices) == [1, 2] and prices[1]["a"] == 500_000 and prices[2]["a"] > prices[2]["b"]


def test_byes_trades_and_the_cap():
    teams = [f"t{i}" for i in range(18)]
    games = pd.DataFrame([(r, t) for r, out in ((0, 10), (1, 0), (2, 4), (12, 6)) for t in teams[out:]],
                         columns=["round_number", "team"])
    assert bye_rounds(games) == [2, 12]                                          # the Opening Round isn't a bye
    assert trades_by_round([2, 12], 13) == {**{r: 2 for r in range(2, 14)}, 12: 3}
    rules = season_rules([2, 12], 10625 / 2)
    assert rules["cap"] == 9_200_000 and rules["byeRounds"] == [2, 12] and rules["field"]["MID"] == 8


def test_players_as_the_solver_reads_them():
    rounds = pd.DataFrame([("b", 2, 0.5, 70.0), ("b", 1, 0.9, 80.123), ("a", 1, 0.0, NAN), ("a", 2, 1.0, 60.0),
                           ("b", 0, 1.0, 99.0), ("c", 1, 1.0, 50.0), ("d", 1, 1.0, 50.0)],
                          columns=["player_id", "round_number", "chance", "expected_score"])
    got = solver_players(rounds, {"a": 300_000, "b": 500_000, "c": 400_000}, {"a": ["MID"], "b": ["DEF", "FWD"],
                                                                            "d": ["RUC"]}, {"b": 520_400.4})
    assert got == [
        {"id": "a", "positions": ["MID"], "price": 300_000, "games": [None, {"chance": 1.0, "score": 60.0}], "gain": 0},
        {"id": "b", "positions": ["DEF", "FWD"], "price": 500_000,
         "games": [{"chance": 0.9, "score": 80.12}, {"chance": 0.5, "score": 70.0}], "gain": 20_400}]
    assert all(isinstance(p["price"], int) and not isinstance(p["price"], np.integer) for p in got)


def test_a_postponed_opening_round_game_moves_no_price():
    games = pd.DataFrame([(2025, 0, "2025-03-07"), (2025, 1, "2025-03-13"), (2025, 0, "2025-03-13"),
                          (2025, 0, "2025-08-27"), (2025, 5, "2025-04-10"), (2026, 0, "2026-03-05"),
                          (2026, 1, "2026-03-12"), (2023, 1, "2023-03-16")],
                         columns=["season", "round_number", "date"])
    games["date"] = pd.to_datetime(games["date"])
    got = priced_games(games)
    assert got.index.tolist() == [0, 1, 4, 5, 6, 7]


def _tables():
    table = pd.DataFrame([("a", 1, "g1", 0.9, 80.0), ("a", 2, None, 0.8, NAN), ("b", 1, "g2", 0.5, 60.0),
                          ("b", 2, "g3", 0.4, 60.0)],
                         columns=["player_id", "round_number", "game_key", "chance", "expected_score"])
    naive = pd.DataFrame([("a", 70.0, 0.5), ("b", 40.0, 2.0)], columns=["player_id", "naive_rest_avg", "naive_games"])
    return table, naive


def test_naive_has_plain_averages_and_the_share_of_games_played():
    got = naive_rounds(*_tables())
    assert got["expected_score"].fillna(-1).tolist() == [70.0, -1, 40.0, 40.0]
    assert got["chance"].tolist() == [0.5, 0.0, 1.0, 1.0]


def test_plain_has_naives_scores_and_our_chances():
    table, naive = _tables()
    got = plain_rounds(table, naive)
    assert got["expected_score"].fillna(-1).tolist() == [70.0, -1, 40.0, 40.0]
    assert got["chance"].tolist() == [0.9, 0.8, 0.5, 0.4]
    assert table["expected_score"].iloc[0] == 80.0                                # ours is left alone


def test_prices_under_another_id_are_added_and_a_missing_price_is_carried():
    stored = {1: {"a": 100}, 2: {"a": 110, "b": 200}, 3: {"b": 210}, 4: {"a": 130}}
    rows = pd.DataFrame([("theirs", 1, 900), ("theirs", 2, 910), ("unknown", 1, 5)],
                        columns=["player_id", "round", "price"])
    added = with_prices(stored, rows, {"theirs": "c"})
    assert added[1] == {"a": 100, "c": 900} and added[2]["c"] == 910 and "c" not in stored[1]
    got = carried_prices(added)
    assert got[3] == {"a": 110, "b": 210, "c": 910} and got[4] == {"a": 130, "b": 210, "c": 910}
    assert got[1] == {"a": 100, "c": 900}                                         # nothing is carried back


def test_the_magic_number_of_real_prices_leaves_opening_round_players_out_of_round_1():
    ids = [f"p{i:02d}" for i in range(60)]
    scores = {p: {1: 60.0, 2: 90.0} for p in ids}
    start = {p: 400_000 + 5_000 * i for i, p in enumerate(ids)}
    built, magic = rebuilt_prices(start, scores)
    got = real_point_magic(built, scores)
    assert got[1] == pytest.approx(magic[1], rel=0.002) and got[2] == pytest.approx(magic[2], rel=0.002)
    twice = {**scores, **{p: {0: 50.0, 1: 60.0} for p in ids[:20]}}               # 40 left: too few for Round 1
    assert 1 not in real_point_magic(built, twice)
