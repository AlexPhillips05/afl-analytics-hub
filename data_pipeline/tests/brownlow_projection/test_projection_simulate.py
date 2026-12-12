import numpy as np
import pandas as pd
import pytest

from brownlow.plackett_luce import vote_probabilities
from brownlow_projection.simulate import GameSlots, draw_votes, keep_rows, simulate_totals, summarise


def test_gumbel_draws_match_the_exact_vote_probabilities():
    scores = np.array([2.0, 1.0, 0.5, 0.0, -1.0])
    exact = vote_probabilities(scores, np.array([0]))
    slots, real = draw_votes(scores[None, :], np.ones((1, 5)), np.random.default_rng(3), 40_000)
    assert real.all()
    for k in range(3):
        freq = np.bincount(slots[:, 0, k], minlength=5) / 40_000
        assert freq == pytest.approx(exact[:, k], abs=0.012)


def _game(players, scores=None, chances=None):
    n = len(players)
    return GameSlots(np.array(players), np.zeros(n) if scores is None else np.array(scores, dtype=float),
                     np.ones(n) if chances is None else np.array(chances, dtype=float))


def test_every_game_gives_out_three_two_one():
    games = [_game([0, 1, 2, 3]), _game([0, 1, 4, 5]), _game([2, 3, 4, 5, 6])]
    totals = simulate_totals(games, 7, 500, np.random.default_rng(0))
    assert totals.shape == (500, 7)
    assert (totals.sum(axis=1) == 18).all()


def test_absent_players_never_poll_and_short_games_give_fewer_votes():
    games = [_game([0, 1, 2], chances=[1.0, 1.0, 0.0]), _game([3, 4], scores=[5.0, 0.0])]
    totals = simulate_totals(games, 5, 300, np.random.default_rng(1), batch=64)
    assert (totals[:, 2] == 0).all()
    assert (totals.sum(axis=1) == 10).all()      # 3 + 2 in each game


def test_shared_wins_count_for_each_player_and_ineligible_players_never_win():
    totals = np.array([[5.0, 5.0, 1.0], [6.0, 2.0, 1.0]])
    out = summarise(totals, np.array([False, False, False]))
    assert out["p_win"] == pytest.approx([1.0, 0.5, 0.0])
    assert out["expected_total"] == pytest.approx([5.5, 3.5, 1.0])
    assert out["p_top3"] == pytest.approx([1.0, 1.0, 1.0])

    blocked = summarise(np.array([[9.0, 5.0, 1.0], [9.0, 4.0, 6.0]]), np.array([True, False, False]))
    assert np.isnan(blocked["p_win"][0])
    assert blocked["p_win"][1:] == pytest.approx([0.5, 0.5])


def test_kept_rows_are_contenders_and_the_top_n():
    table = pd.DataFrame({"player_id": list("abcd"), "expected_total": [20.0, 15.0, 3.0, 1.0],
                          "p_win": [0.7, 0.0, 0.3, np.nan]})
    assert keep_rows(table, top_n=2)["player_id"].tolist() == ["a", "b", "c"]


def test_sigma_zero_matches_the_default_for_the_same_seed():
    games = [_game([0, 1, 2, 3], scores=[1.0, 0.5, 0.0, -1.0]) for _ in range(5)]
    default = simulate_totals(games, 4, 300, np.random.default_rng(7))
    zero = simulate_totals(games, 4, 300, np.random.default_rng(7), sigma=0.0)
    assert (default == zero).all()


def test_every_game_still_gives_out_three_two_one_with_an_offset():
    games = [_game([0, 1, 2, 3]), _game([0, 1, 4, 5]), _game([2, 3, 4, 5, 6])]
    totals = simulate_totals(games, 7, 500, np.random.default_rng(0), sigma=2.0)
    assert (totals.sum(axis=1) == 18).all()


def test_the_offset_is_shared_across_a_players_games():
    games = [_game([0, 1, 2, 3, 4, 5]) for _ in range(20)]
    plain = simulate_totals(games, 6, 4_000, np.random.default_rng(1), sigma=0.0)
    offset = simulate_totals(games, 6, 4_000, np.random.default_rng(1), sigma=3.0)
    assert offset[:, 0].std() > 1.5 * plain[:, 0].std()
