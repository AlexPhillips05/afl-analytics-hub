import math

import pytest
from sklearn.linear_model import LinearRegression

from elo.config import EloConfig
from layer2.artifact import TrainedModel
from predictions.rating_scale import ELO_IMPLIED, MARGIN_MODEL, points_per_elo


def _model(kind, estimator=None, features=("elo_diff", "vai_diff")):
    return TrainedModel(kind=kind, estimator=estimator, feature_names=list(features), elo_config_name="TUNED_CONFIG",
                        trained_seasons=(2010, 2026), params={})


def test_linear_baseline_uses_its_elo_diff_coefficient():
    # margin = 0.12 * elo_diff + 0.10 * vai_diff, exactly
    fitted = LinearRegression().fit([[0, 0], [100, 0], [0, 100]], [0, 12, 10])

    value, source = points_per_elo(_model("baseline", fitted, ("elo_diff", "vai_diff")), EloConfig())

    assert (value, source) == (pytest.approx(0.12), MARGIN_MODEL)


def test_coefficient_is_found_by_name_not_position():
    fitted = LinearRegression().fit([[0, 0], [100, 0], [0, 100]], [0, 10, 12])  # vai first, elo second

    value, _ = points_per_elo(_model("baseline", fitted, ("vai_diff", "elo_diff")), EloConfig())

    assert value == pytest.approx(0.12)


def test_other_models_fall_back_to_elos_own_margin_per_point():
    value, source = points_per_elo(_model("xgboost"), EloConfig(outcome_scale=18.0))

    assert (value, source) == (pytest.approx(18.0 * math.log(10) / 400), ELO_IMPLIED)
