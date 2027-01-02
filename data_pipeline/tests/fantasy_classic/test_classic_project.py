import numpy as np
import pandas as pd
import pytest

from fantasy_classic.prices import breakeven, magic_number, next_price, weigh
from fantasy_classic.project import by_round, project_prices, recent_scores
from fantasy_projection.season import SeasonInputs


def test_recent_scores_are_this_seasons_latest_first_before_the_priced_round():
    games = pd.DataFrame([("a", 2027, r, False, f"2027-04-{r:02d}", s) for r, s in ((1, 50), (2, 60), (3, 70))]
                         + [("a", 2026, 9, False, "2026-06-01", 99), ("a", 2027, 25, True, "2027-04-01", 98)],
                         columns=["player_id", "season", "round_number", "is_final", "date", "fantasy_points"])
    got = recent_scores(games, 2027, 3, ["a", "b"])
    np.testing.assert_array_equal(got[0], [60, 50, np.nan, np.nan, np.nan])
    assert np.isnan(got[1]).all()


def _rounds():
    return pd.DataFrame([("a", 1, 0.0), ("a", 2, np.nan), ("a", 3, 1.0), ("b", 1, 0.0), ("b", 2, 1.0), ("b", 3, 2.0)],
                        columns=["player_id", "round_number", "slot"])


def test_games_land_in_their_rounds_and_a_bye_has_none():
    plays, scores = np.ones((1, 2, 3), bool), np.arange(6.0).reshape(1, 2, 3)
    numbers, on, points = by_round(_rounds(), ["a", "b"], plays, scores)
    assert numbers == [1, 2, 3]
    assert on[0].tolist() == [[True, False, True], [True, True, True]]
    assert points[0, 0, 2] == 1.0 and points[0, 1].tolist() == [3.0, 4.0, 5.0]


def test_a_postponed_opening_round_game_moves_no_price():
    rounds = pd.DataFrame([("a", 0, 1.0), ("a", 1, 0.0), ("b", 0, 0.0), ("b", 1, 1.0)],
                          columns=["player_id", "round_number", "slot"])
    _, on, _ = by_round(rounds, ["a", "b"], np.ones((1, 2, 2), bool), np.ones((1, 2, 2)))
    assert on[0].tolist() == [[False, True], [True, True]]


def test_projection_covers_priced_players_only():
    players = pd.DataFrame({"player_id": ["b", "a", "unpriced"]})
    empty = np.zeros((3, 3))
    rounds = pd.concat([_rounds(), _rounds().query("player_id == 'a'").assign(player_id="unpriced")])
    inputs = SeasonInputs(2027, -1, 3, players, empty, empty, empty, rounds)
    sim = {"plays": np.ones((4, 3, 3), bool), "scores": np.full((4, 3, 3), 60.0)}
    out = project_prices(inputs, sim, {"a": 400_000, "b": 800_000, "elsewhere": 300_000}, np.full((3, 5), np.nan), 2027,
                         1)
    assert out.values["player_id"].tolist() == ["a", "b"]
    values = out.values.set_index("player_id")
    assert values.loc["a", "priced_at"] == pytest.approx(400_000 / 10625)      # pre-season: the starting magic number
    assert values.loc["a", "breakeven"] == pytest.approx(400_000 / out.magic[1])
    prices = out.prices.set_index(["player_id", "round"])
    assert prices.loc[("a", 1), "price"] > 400_000 > 0 and prices.loc[("b", 1), "price"] < 800_000
    assert prices.loc[("a", 2), "price"] == prices.loc[("a", 1), "price"]        # his bye
    assert (out.prices["price_p10"] <= out.prices["price_p90"]).all()


def _world(after_round, extra=()):
    """Two priced players and one without, out of id order; each has his own scores, history and price."""
    players = pd.DataFrame({"player_id": ["c", "x", "a"]})
    rows = [(p, r, float(slot)) for p in ("c", "x", "a") for slot, r in enumerate((7, 8))]
    rounds = pd.DataFrame([*rows, *extra], columns=["player_id", "round_number", "slot"])
    empty = np.zeros((3, 3))
    inputs = SeasonInputs(2027, after_round, 2, players, empty, empty, empty, rounds)
    scores = np.array([[[90.0, 80.0, 200.0], [150.0, 150.0, 0.0], [40.0, 55.0, 0.0]]])
    recent = np.array([[100.0, 95, 90, 85, 80], [1, 1, 1, 1, 1], [30, 35, np.nan, np.nan, np.nan]])
    return inputs, {"plays": np.ones((1, 3, 3), bool), "scores": scores}, recent


PRICES = {"a": 300_000, "c": 950_000}


def test_each_player_keeps_his_own_scores_history_and_price():
    inputs, sim, recent = _world(6)
    out = project_prices(inputs, sim, PRICES, recent, 2027, 7)
    price = np.array([300_000.0, 950_000.0])
    points, missing = weigh([[40, 30, 35, np.nan, np.nan], [90, 100, 95, 90, 85]])
    magic = magic_number(price, points, missing)
    assert out.magic[7] == pytest.approx(magic)
    after = out.prices[out.prices["round"] == 7].set_index("player_id")["price"]
    assert after[["a", "c"]].to_numpy() == pytest.approx(
        np.round(next_price(price, points, missing, magic) / 1000) * 1000)
    assert out.values.set_index("player_id")["breakeven"][["a", "c"]].to_numpy() == pytest.approx(
        breakeven(price, recent[[2, 0]], magic))


def test_an_earlier_round_still_to_play_is_left_out():
    """c's Round 3 game was postponed: on its own it would set everyone's magic number from one player's score."""
    inputs, sim, recent = _world(6)
    plain = project_prices(inputs, sim, PRICES, recent, 2027, 7)
    late, sim, recent = _world(6, extra=[("c", 3, 2.0)])
    out = project_prices(late, sim, PRICES, recent, 2027, 7)
    pd.testing.assert_frame_equal(out.values, plain.values)
    pd.testing.assert_frame_equal(out.prices, plain.prices)


def test_pre_season_keeps_the_opening_round():
    inputs, sim, recent = _world(-1)
    inputs.rounds["round_number"] -= 7                       # rounds 0 and 1
    assert list(project_prices(inputs, sim, PRICES, recent, 2025, 1).magic) == [0, 1]
