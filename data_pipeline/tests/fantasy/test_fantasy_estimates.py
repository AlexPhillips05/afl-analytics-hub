import pandas as pd

from fantasy.estimates import BACKTEST, FantasyEstimate, backtest_status, build_estimates
from fantasy.scoring import STATS


def test_build_estimates_from_rows_and_predictions():
    rows = pd.DataFrame({"fixture_id": ["f1"], "player_id": ["a"], "status": ["selected"], "position": ["C"]},
                        index=[5])
    preds = pd.DataFrame({"expected_tog": [82.0], **{s: [1.0] for s in STATS}, "expected_score": [90.5],
                          "p10": [60.0], "p50": [89.0], "p90": [121.0]}, index=[5])
    (est,) = build_estimates(rows, preds, BACKTEST, "v1")
    assert est == FantasyEstimate("f1", "a", BACKTEST, "selected", "C", 82.0, *[1.0] * 9, 90.5, 60.0, 89.0, 121.0,
                                  "v1")


def test_backtest_status_from_named_position():
    assert [backtest_status(p) for p in ("C", "INT", "SUB", "EMERG", None)] == [
        "selected", "bench", "bench", "emergency", "selected"]
