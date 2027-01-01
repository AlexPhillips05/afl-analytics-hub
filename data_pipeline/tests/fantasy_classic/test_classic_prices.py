import json

import numpy as np
import pytest

from fantasy_classic.prices import breakeven, magic_number, next_price, simulate_prices, weigh

NAN = float("nan")


# Real 2025 prices: (price before, scores latest first, magic number that round, price after)
@pytest.mark.parametrize("old, scores, magic, new", [
    (1_024_000, [91, 104, NAN, NAN, NAN], 9760, 1_010_000),        # two games
    (827_000, [96, 74, 79, NAN, NAN], 9760, 827_000),              # three
    (493_000, [56, 34, 37, NAN, NAN], 9760, 480_000),
    (1_074_000, [103, 119, 78, 127, 106], 9942, 1_068_000),        # five
    (770_000, [79, 51, 87, 62, 67], 9942, 752_000),
    (396_000, [46, 29, 49, 41, 22], 9942, 396_000),
])
def test_real_2025_prices(old, scores, magic, new):
    points, missing = weigh(scores)
    assert next_price(old, points, missing, magic) == pytest.approx(new, abs=2500)


def test_a_game_not_played_counts_at_the_current_price():
    points, missing = weigh([50, NAN, NAN, NAN, NAN])
    assert missing == pytest.approx(10 / 15)
    assert next_price(500_000, points, missing, 10_000) == pytest.approx(500_000)        # scored what he is priced at


def test_scoring_the_breakeven_leaves_the_price_unchanged():
    price = np.array([500_000.0, 922_000.0, 700_000.0])
    recent = np.array([[80, 70, NAN, NAN, NAN], [NAN] * 5, [60, 70, 80, 90, 100.0]])
    need = breakeven(price, recent, 9800)
    points, missing = weigh(np.column_stack([need, recent[:, :4]]))
    assert next_price(price, points, missing, 9800) == pytest.approx(price)
    assert need[1] == pytest.approx(922_000 / 9800)          # no games yet: the average he is priced at


def test_the_magic_number_leaves_the_total_price_unchanged():
    old = np.array([1_000_000.0, 300_000.0, 600_000.0])
    points, missing = weigh([[90, NAN, NAN, NAN, NAN], [70, 60, NAN, NAN, NAN], [50, 50, 50, 50, 50]])
    magic = magic_number(old, points, missing)
    assert next_price(old, points, missing, magic).sum() == pytest.approx(old.sum())
    assert np.isnan(magic_number([], [], []))


def test_simulated_prices_follow_the_formula_round_by_round():
    price, recent = np.array([500_000.0, 1_000_000.0]), np.full((2, 5), NAN)
    plays = np.array([[[True, True], [True, False]]])        # one simulation; the second player misses round 2
    scores = np.array([[[80.4, 60.0], [90.0, 200.0]]])
    out, magic = simulate_prices(price, recent, plays, scores)
    points, missing = weigh([[80, NAN, NAN, NAN, NAN], [90, NAN, NAN, NAN, NAN]])        # scores are whole numbers
    first = magic_number(price, points, missing)
    assert magic[0, 0] == pytest.approx(first)
    assert out[0, :, 0] == pytest.approx(np.round(next_price(price, points, missing, first) / 1000) * 1000)
    assert out[0, 1, 1] == out[0, 1, 0]                      # didn't play: price kept
    assert out.dtype == np.float32


def test_scores_carry_over_between_rounds_and_only_for_games_played():
    price = np.array([500_000.0, 1_000_000.0])
    plays = np.array([[[True, True, True], [True, False, True]]])       # the second player misses round 2, then returns
    scores = np.array([[[80.0, 60.0, 50.0], [90.0, 200.0, 70.0]]])
    out, magic = simulate_prices(price, np.full((2, 5), NAN), plays, scores)
    after_one = out[0, :, 0].astype(float)
    points, missing = weigh([60, 80, NAN, NAN, NAN])                    # round 2: one player, so his price holds
    assert magic[0, 1] == pytest.approx(magic_number(after_one[:1], points, missing))
    assert out[0, 0, 1] == after_one[0]
    points, missing = weigh([[50, 60, 80, NAN, NAN], [70, 90, NAN, NAN, NAN]])        # not the 200 he didn't play for
    third = magic_number(after_one, points, missing)
    assert magic[0, 2] == pytest.approx(third)
    assert out[0, :, 2] == pytest.approx(np.round(next_price(after_one, points, missing, third) / 1000) * 1000)


def test_a_round_with_no_games_moves_nothing():
    out, magic = simulate_prices(
        np.array([500_000.0]), np.full((1, 5), NAN), np.zeros((3, 1, 1), bool), np.ones((3, 1, 1)))
    assert (out == 500_000).all() and np.isnan(magic).all()


def test_the_cases_shared_with_the_website_are_current():
    from tests.fantasy_classic.make_price_cases import PATH, rows
    assert json.loads(PATH.read_text()) == rows()
