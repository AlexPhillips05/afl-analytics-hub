import numpy as np
import pandas as pd
import pytest

from brownlow.artifact import BrownlowModel
from brownlow.plackett_luce import PlackettLuce, sequence_log_probs, vote_probabilities
from brownlow.scaling import chosen_rows, game_starts
from brownlow.training import fit_temperature


def _draw_games(rng, scores_per_game):
    """Votes drawn by Gumbel top-3 for each game's scores; returns flat scores, game codes, votes."""
    s, game, votes = [], [], []
    for g, sc in enumerate(scores_per_game):
        keyed = sc + rng.gumbel(size=len(sc))
        order = np.argsort(-keyed)
        v = np.zeros(len(sc), dtype=int)
        v[order[:3]] = [3, 2, 1]
        s.append(sc), game.append(np.full(len(sc), g)), votes.append(v)
    return np.concatenate(s), np.concatenate(game), np.concatenate(votes)


def test_sequence_log_probs_matches_the_fitted_model():
    rng = np.random.default_rng(0)
    X = rng.normal(size=(60, 2))
    game = np.repeat(np.arange(6), 10)
    votes = np.tile([3, 2, 1, 0, 0, 0, 0, 0, 0, 0], 6)
    model = PlackettLuce(alpha=0.01).fit(X, game, votes)
    starts = game_starts(game)
    assert sequence_log_probs(model.scores(X), starts, chosen_rows(votes, starts)) == pytest.approx(
        model.log_prob_by_game(X, game, votes))


def test_fit_temperature_recovers_a_known_flattening():
    rng = np.random.default_rng(1)
    true_scores = [rng.normal(scale=2.0, size=20) for _ in range(600)]
    # Votes are drawn from scores / 2, so the stored scores are twice too sharp: T should be close to 2.
    _, game, votes = _draw_games(rng, [s / 2.0 for s in true_scores])
    T = fit_temperature(np.concatenate(true_scores), game, votes)
    assert T == pytest.approx(2.0, abs=0.3)


class _Fixed:
    """Stands in for a fitted PlackettLuce: scores are the first feature column."""
    def scores(self, X):
        return X[:, 0]

    def predict(self, X, game):
        return vote_probabilities(self.scores(X), game_starts(game))


def _model(temperature: float) -> BrownlowModel:
    return BrownlowModel("plackett_luce", _Fixed(), ["x"], 0.001, (2012, 2021), "v", temperature)


def test_predict_divides_scores_by_temperature():
    features = pd.DataFrame({"match_id": ["m"] * 5, "x": [3.0, 1.0, 0.0, -1.0, -2.0]})
    plain, flat = _model(1.0).predict(features), _model(2.0).predict(features)
    assert plain == pytest.approx(_Fixed().predict(features[["x"]].to_numpy(), np.zeros(5, dtype=int)))
    assert flat[0, 0] < plain[0, 0]                      # flatter
    assert np.argmax(flat[:, 0]) == np.argmax(plain[:, 0])  # same ranking
    assert flat.sum(axis=0) == pytest.approx([1.0, 1.0, 1.0])


def test_old_artifacts_default_to_no_temperature():
    old = BrownlowModel.__new__(BrownlowModel)
    old.__dict__.update(kind="plackett_luce", estimator=_Fixed(), feature_names=["x"], alpha=0.001,
                        trained_seasons=(2012, 2021), version="v")   # pickled before the field existed
    assert old.temperature == 1.0
