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
    home_lineup: float | None = None     # lineup adjustment, Elo points (None: no lineup model or no data)
    away_lineup: float | None = None
    lineup_source: str | None = None     # "sheet", "expected", "none"; None without the lineup model
    lineup_notes: list[dict] | None = None
    pred_total: float | None = None       # both sides' points (None: no scores model)
    margin_spread: float | None = None    # 10-90% margin range: points either side of pred_home_margin
    rain_points: float | None = None      # points already taken off pred_total for rain (None: none)


def apply_lineup(pre: dict[str, float], home_lineup: float | None, away_lineup: float | None) -> dict:
    """`pre` with each side's lineup adjustment (Elo points; None = none) added to its strength: the win probability
    is the engine's logistic on the shifted gap."""
    h, a = home_lineup or 0.0, away_lineup or 0.0
    gap = (pre["home_rating"] + pre["home_vai"] + h) - (pre["away_rating"] + pre["away_vai"] + a)
    return {**pre, "home_lineup": home_lineup, "away_lineup": away_lineup,
            "expected_home_win_prob": 1 / (1 + 10 ** (-gap / 400))}


def margin_inputs(pre: dict[str, float]) -> dict[str, float]:
    """Layer 2 inputs from EloEngine.predict output (same definitions as features.build); a lineup shift
    moves elo_diff."""
    shift = (pre.get("home_lineup") or 0.0) - (pre.get("away_lineup") or 0.0)
    return {
        "elo_diff": pre["home_rating"] - pre["away_rating"] + shift,
        "vai_diff": pre["home_vai"] - pre["away_vai"],
        "elo_home_win_prob": pre["expected_home_win_prob"],
    }


def make_prediction(fixture_id: str, source: str, model_version: str, home_team: str, away_team: str,
                    pre: dict[str, float], pred_home_margin: float, lineup_source: str | None = None,
                    lineup_notes: list[dict] | None = None) -> Prediction:
    """Tip the home team when its win probability is at least 0.5 (as elo.evaluation.tip_correct scores it).

    Numbers are stored as plain floats (numpy scalars can't be sent to the database).
    """
    p = float(pre["expected_home_win_prob"])
    as_float = lambda v: None if v is None else float(v)  # noqa: E731
    return Prediction(
        fixture_id=fixture_id, source=source, model_version=model_version,
        home_elo=float(pre["home_rating"]), away_elo=float(pre["away_rating"]),
        home_vai=float(pre["home_vai"]), away_vai=float(pre["away_vai"]),
        tip_team=home_team if p >= 0.5 else away_team, home_win_prob=p, pred_home_margin=float(pred_home_margin),
        home_lineup=as_float(pre.get("home_lineup")), away_lineup=as_float(pre.get("away_lineup")),
        lineup_source=lineup_source, lineup_notes=lineup_notes,
    )
