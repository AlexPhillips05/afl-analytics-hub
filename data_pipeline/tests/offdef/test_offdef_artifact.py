import joblib
import pytest

from offdef.artifact import OffDefModel, load, save
from offdef.config import OffDefConfig


def _model():
    return OffDefModel(variant="A", config=OffDefConfig(k_late=0.12), blend_beta=13.5, gamma=3.0,
                       coefficients={"elo_diff": 0.12, "vai_diff": 0.1, "lineup_diff": 0.66, "od_margin": 0.36},
                       intercept=1.2,
                       baseline_coefficients={"elo_diff": 0.1, "vai_diff": 0.1, "lineup_diff": 0.5},
                       baseline_intercept=1.1, holdout_config=OffDefConfig(), holdout_gamma=2.8, adopted=False,
                       trained_seasons=(2013, 2026))


def test_round_trip(tmp_path):
    path = tmp_path / "sub" / "offdef_model.joblib"
    save(_model(), path)
    assert load(path) == _model()


def test_load_rejects_other_objects(tmp_path):
    path = tmp_path / "x.joblib"
    joblib.dump({"not": "a model"}, path)
    with pytest.raises(TypeError, match="OffDefModel"):
        load(path)
