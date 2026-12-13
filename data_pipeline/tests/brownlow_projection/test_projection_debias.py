import numpy as np
import pytest

from brownlow.plackett_luce import vote_probabilities
from brownlow_projection import debias
from brownlow_projection.debias import batch_expected_votes, debias_scores, debiased_game_scores

VOTES = np.array([3.0, 2.0, 1.0])
FAVOURITE = np.array([3.0, 1.5, 0.5, 0.0, -0.5, -1.0])


def _ev(s):
    return vote_probabilities(np.asarray(s, dtype=float), np.array([0])) @ VOTES


def _mean_ev_under_offset(s, sigma, draws, seed):
    offsets = np.random.default_rng(seed).normal(0.0, sigma, (draws, len(s)))
    return batch_expected_votes(s[None, :] + offsets).mean(axis=0)


def test_batch_expected_votes_match_vote_probabilities_row_by_row():
    S = np.random.default_rng(0).normal(0.0, 2.0, (25, 9))
    S[3] += 50.0                                     # large scores: stable via each row's max
    S[4, 0] = 8.0                                    # a dominant player
    out = batch_expected_votes(S)
    assert out.shape == S.shape
    for r in range(len(S)):
        assert out[r] == pytest.approx(_ev(S[r]), abs=1e-9)
    assert out.sum(axis=1) == pytest.approx(6.0)


def test_sigma_zero_is_the_identity():
    assert (debias_scores(FAVOURITE, 0.0, seed=1) == FAVOURITE).all()


def test_debiased_scores_keep_every_players_mean_under_the_offset():
    e = _ev(FAVOURITE)
    plain = _mean_ev_under_offset(FAVOURITE, 1.0, 20_000, seed=99)
    assert plain[0] < e[0] - 0.05                    # a random offset pulls the favourite down
    s_star = debias_scores(FAVOURITE, 1.0, seed=1)
    fixed = _mean_ev_under_offset(s_star, 1.0, 20_000, seed=99)
    assert fixed == pytest.approx(e, abs=0.02)


def test_the_solve_is_deterministic_for_a_seed():
    assert (debias_scores(FAVOURITE, 1.0, seed=4) == debias_scores(FAVOURITE, 1.0, seed=4)).all()


def test_the_cache_returns_the_same_solve():
    debias._CACHE.clear()
    first = debiased_game_scores("m1", ["a", "b", "c", "d", "e", "f"], FAVOURITE, 1.0)
    again = debiased_game_scores("m1", ["a", "b", "c", "d", "e", "f"], FAVOURITE.copy(), 1.0)
    assert again is first
    assert (first == debias_scores(FAVOURITE, 1.0, seed=debias.seed_for("m1"))).all()
