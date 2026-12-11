"""How many points of predicted margin one Elo point is worth: shows ratings as points against an average club."""
import math

from elo.config import EloConfig
from layer2.artifact import TrainedModel

MARGIN_MODEL = "margin_model"
ELO_IMPLIED = "elo_implied"


def points_per_elo(model: TrainedModel, config: EloConfig) -> tuple[float, str]:
    """(points per Elo point, source). The linear baseline margin model's elo_diff coefficient, so ratings agree with
    the tips' predicted margins; any other model has no single slope, so fall back to Elo's own soft-outcome scale
    (outcome_scale x ln 10 / 400)."""
    if model.kind == "baseline":
        return float(model.estimator.coef_[model.feature_names.index("elo_diff")]), MARGIN_MODEL
    return config.outcome_scale * math.log(10) / 400, ELO_IMPLIED
