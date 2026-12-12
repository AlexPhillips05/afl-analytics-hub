import itertools

import numpy as np
import pytest

from brownlow.ordinal import OrdinalLogit, _nll, rescale_within_games
from tests.brownlow.test_plackett_luce import _sample_games


def test_gradient_matches_finite_differences():
    rng = np.random.default_rng(0)
    X = rng.normal(size=(200, 3))
    y = rng.integers(0, 4, size=200)
    params = np.array([0.3, -0.2, 0.1, 1.0, -0.5, 0.2])
    _, grad = _nll(params, X, y, alpha=0.01)
    eps = 1e-6
    for i in range(len(params)):
        d = np.zeros(len(params))
        d[i] = eps
        numeric = (_nll(params + d, X, y, 0.01)[0] - _nll(params - d, X, y, 0.01)[0]) / (2 * eps)
        assert grad[i] == pytest.approx(numeric, rel=1e-5, abs=1e-9)


def test_rescaling_makes_each_vote_level_sum_to_one_per_game():
    raw = np.array([[0.2, 0.1, 0.1], [0.1, 0.3, 0.1], [0.05, 0.05, 0.2], [0.5, 0.2, 0.1], [0.3, 0.3, 0.3]])
    scaled = rescale_within_games(raw, np.array([0, 3]))
    assert scaled[:3].sum(axis=0) == pytest.approx([1, 1, 1])
    assert scaled[3:].sum(axis=0) == pytest.approx([1, 1, 1])


def test_fit_ranks_players_like_the_generating_model():
    rng = np.random.default_rng(4)
    X, game, votes = _sample_games(rng, np.array([1.5, -0.8]))
    model = OrdinalLogit(alpha=0.0).fit(X, game, votes)
    assert model.coef_[0] > 0 > model.coef_[1]
    assert np.all(np.diff(model.cuts_) > 0)
    probs = model.predict(X, game)
    assert probs.reshape(400, 20, 3).sum(axis=1) == pytest.approx(np.ones((400, 3)))


def test_game_log_prob_is_a_proper_distribution_over_distinct_triples():
    rng = np.random.default_rng(5)
    X, game, votes = _sample_games(rng, np.array([1.0]), games=50, players=5)
    model = OrdinalLogit(alpha=0.0).fit(X, game, votes)
    Xg = X[:5]
    total = 0.0
    for c3, c2, c1 in itertools.permutations(range(5), 3):
        v = np.zeros(5, dtype=int)
        v[[c3, c2, c1]] = [3, 2, 1]
        total += np.exp(model.log_prob_by_game(Xg, np.zeros(5), v)[0])
    assert total == pytest.approx(1.0)
