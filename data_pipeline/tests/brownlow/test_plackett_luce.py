import itertools

import numpy as np
import pytest

from brownlow.plackett_luce import PlackettLuce, _stage_terms, vote_probabilities
from brownlow.scaling import chosen_rows, game_starts


def _sample_games(rng, weights, games=400, players=20):
    X = rng.normal(size=(games * players, len(weights)))
    game = np.repeat(np.arange(games), players)
    votes = np.zeros(games * players, dtype=int)
    for g in range(games):
        rows = np.arange(g * players, (g + 1) * players)
        remaining = list(rows)
        for level in (3, 2, 1):
            w = np.exp(X[remaining] @ weights)
            pick = rng.choice(len(remaining), p=w / w.sum())
            votes[remaining.pop(pick)] = level
    return X, game, votes


def test_game_starts_requires_contiguous_games():
    assert list(game_starts(np.array([5, 5, 2, 2, 2, 9]))) == [0, 2, 5]
    with pytest.raises(ValueError, match="contiguous"):
        game_starts(np.array([1, 2, 1]))


def test_chosen_rows_needs_exactly_one_of_each_vote():
    starts = np.array([0])
    assert chosen_rows(np.array([0, 1, 3, 2]), starts).tolist() == [[2, 3, 1]]
    with pytest.raises(ValueError, match="3 votes"):
        chosen_rows(np.array([3, 3, 2, 1]), starts)


def test_gradient_matches_finite_differences():
    rng = np.random.default_rng(0)
    X, game, votes = _sample_games(rng, np.array([0.8, -0.5, 0.2]), games=30, players=8)
    starts = game_starts(game)
    chosen = chosen_rows(votes, starts)
    w = np.array([0.3, -0.1, 0.4])
    _, grad = _stage_terms(X @ w, X, starts, chosen)
    eps = 1e-6
    for i in range(3):
        d = np.zeros(3)
        d[i] = eps
        up = _stage_terms(X @ (w + d), X, starts, chosen)[0].sum()
        down = _stage_terms(X @ (w - d), X, starts, chosen)[0].sum()
        assert grad[i] == pytest.approx((up - down) / (2 * eps), rel=1e-5)


def test_probabilities_match_brute_force_enumeration():
    s = np.array([0.5, -0.2, 1.3, 0.0, -1.0])
    e = np.exp(s)
    brute = np.zeros((5, 3))
    for j, k, i in itertools.permutations(range(5), 3):
        p = e[j] / e.sum() * e[k] / (e.sum() - e[j]) * e[i] / (e.sum() - e[j] - e[k])
        brute[j, 0] += p
        brute[k, 1] += p
        brute[i, 2] += p
    assert vote_probabilities(s, np.array([0])) == pytest.approx(brute, abs=1e-12)


def test_each_game_gives_one_of_each_vote_and_six_in_total():
    rng = np.random.default_rng(1)
    s = rng.normal(size=46 + 44)
    probs = vote_probabilities(s, np.array([0, 46]))
    for block in (probs[:46], probs[46:]):
        assert block.sum(axis=0) == pytest.approx([1, 1, 1])
        assert (block @ [3, 2, 1]).sum() == pytest.approx(6)


def test_fit_recovers_known_weights():
    rng = np.random.default_rng(2)
    true = np.array([1.5, -0.8])
    X, game, votes = _sample_games(rng, true)
    model = PlackettLuce(alpha=0.0).fit(X, game, votes)
    # Weights are on standardised features; the sampled features are already ~N(0, 1).
    assert model.coef_ == pytest.approx(true, abs=0.2)
    assert model.log_prob_by_game(X, game, votes).shape == (400,)


def test_penalty_shrinks_weights():
    rng = np.random.default_rng(3)
    X, game, votes = _sample_games(rng, np.array([1.5, -0.8]), games=100)
    loose = PlackettLuce(alpha=0.0).fit(X, game, votes)
    tight = PlackettLuce(alpha=1.0).fit(X, game, votes)
    assert np.linalg.norm(tight.coef_) < 0.8 * np.linalg.norm(loose.coef_)
