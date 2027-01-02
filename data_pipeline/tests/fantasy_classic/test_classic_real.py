import numpy as np
import pandas as pd
import pytest

from fantasy_classic.prices import next_price, weigh
from fantasy_classic.real import Real, compare, real_magic, scores_by_round


def season(magic, players=60, seed=1):
    """(prices, scores) of a season priced with `magic` (round -> value), every player playing every round."""
    rng = np.random.default_rng(seed)
    ids = [f"p{i}" for i in range(players)]
    prices = {1: {p: int(rng.integers(300, 1100)) * 1000 for p in ids}}
    scores = {p: {} for p in ids}
    for r, m in magic.items():
        prices[r + 1] = {}
        for p in ids:
            scores[p][r] = float(rng.integers(40, 120))
            latest = [scores[p][k] for k in sorted(scores[p], reverse=True)][:5]
            points, missing = weigh(latest + [np.nan] * (5 - len(latest)))
            prices[r + 1][p] = round(float(next_price(prices[r][p], points, missing, m)) / 1000) * 1000
    return prices, scores


def test_the_real_magic_number_comes_back_whatever_a_few_odd_prices_do():
    prices, scores = season({1: 10_000, 2: 9_800})
    for p in list(prices[2])[:9]:
        prices[2][p] += 60_000
    found = real_magic(prices, scores)
    assert found[1] == pytest.approx(10_000, rel=0.01) and set(found) == {1, 2}
    assert real_magic({r: dict(list(p.items())[:20]) for r, p in prices.items()}, scores) == {}      # too few to say


def test_compare_measures_the_last_round_and_looks_no_further():
    prices, scores = season({1: 10_000, 2: 9_900, 3: 9_950, 4: 7_000})
    real = compare(prices, scores, 4)
    assert real.magic == pytest.approx(9_950, rel=0.01) and real.rounds == 3
    assert real.formula_error < 600 and real.in_use_error < 2_000 and real.problem is None


def test_before_any_price_has_moved_there_is_nothing_to_compare():
    real = compare({1: {"a": 500_000}}, {}, 1)
    assert real.magic is None and real.rounds == 0 and real.problem is None


def test_a_round_that_cant_be_measured_turns_the_figures_off():
    prices, scores = season({r: 9_900 for r in range(1, 8)})
    del prices[7]                                          # one week's file never arrived
    real = compare(prices, scores, 8)
    assert real.magic is None and "couldn't be measured" in real.problem


def test_opening_round_players_dont_count_in_round_one():
    prices, scores = season({1: 10_000}, players=130)
    for p in list(scores)[:70]:
        scores[p][0] = 90.0
        prices[2][p] += 80_000                             # a second move
    real = compare(prices, scores, 2)
    assert real.magic == pytest.approx(10_000, rel=0.01) and real.formula_error < 600


def test_what_turns_the_figures_off():
    assert "formula" in Real(1.0, 2_001.0, 0.0, 1).problem
    assert Real(1.0, 500.0, 2_500.0, 2).problem is None              # too early to judge last round's magic number
    assert "a round ahead" in Real(1.0, 500.0, 2_500.0, 3).problem


def test_scores_leave_out_finals_and_other_seasons():
    games = pd.DataFrame([("a", 2027, 1, False, 80.0), ("a", 2027, 25, True, 99.0), ("a", 2026, 2, False, 70.0),
                          ("a", 2027, 3, False, None)],
                         columns=["player_id", "season", "round_number", "is_final", "fantasy_points"])
    assert scores_by_round(games, 2027) == {"a": {1: 80.0}}
