from dataclasses import dataclass

LIVE, BACKTEST = "live", "backtest"
# Inputs a margin model can use for an unplayed game: everything else in build_features needs the game's own row.
MARGIN_INPUTS = ("elo_diff", "vai_diff", "elo_home_win_prob")


@dataclass(frozen=True)
class Prediction:
    fixture_id: str
    source: str               # LIVE or BACKTEST
    model_version: str
    home_elo: float
    away_elo: float
    home_vai: float
    away_vai: float
    tip_team: str             # AFL Tables name
    home_win_prob: float
    pred_home_margin: float


def margin_inputs(pre: dict[str, float]) -> dict[str, float]:
    """Layer 2 inputs from EloEngine.predict output (same definitions as features.build)."""
    return {
        "elo_diff": pre["home_rating"] - pre["away_rating"],
        "vai_diff": pre["home_vai"] - pre["away_vai"],
        "elo_home_win_prob": pre["expected_home_win_prob"],
    }


def make_prediction(fixture_id: str, source: str, model_version: str, home_team: str, away_team: str,
                    pre: dict[str, float], pred_home_margin: float) -> Prediction:
    """Tip the home team when its win probability is at least 0.5 (as elo.evaluation.tip_correct scores it).

    Numbers are stored as plain floats (numpy scalars can't be sent to the database).
    """
    p = float(pre["expected_home_win_prob"])
    return Prediction(
        fixture_id=fixture_id, source=source, model_version=model_version,
        home_elo=float(pre["home_rating"]), away_elo=float(pre["away_rating"]),
        home_vai=float(pre["home_vai"]), away_vai=float(pre["away_vai"]),
        tip_team=home_team if p >= 0.5 else away_team, home_win_prob=p, pred_home_margin=float(pred_home_margin),
    )
