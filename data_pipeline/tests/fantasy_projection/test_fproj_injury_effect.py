import pandas as pd
import pytest

from fantasy_projection.injury_effect import (SHRINK, InjuryTable, apply_table, bucket, current_reports, fit_table,
                                              table_rows)


@pytest.mark.parametrize("kind, lo, hi, h, expected", [
    ("test", None, None, 1, "test:1"), ("test", None, None, 2, "test:2"), ("test", None, None, 3, None),
    ("tbc", None, None, 1, "tbc:1"), ("tbc", None, None, 3, "tbc:2-3"), ("tbc", None, None, 9, "tbc:4+"),
    ("weeks", 1, 2, 1, "weeks:out"), ("weeks", 1, 2, 2, "weeks:range"), ("weeks", 1, 2, 3, "weeks:after"),
    ("weeks", 1, 2, 4, None), ("weeks", 3, 3, 3, "weeks:out"), ("season", None, None, 14, "season"),
])
def test_buckets(kind, lo, hi, h, expected):
    assert bucket(kind, lo, hi, h) == expected


def test_fit_shrinks_small_buckets_toward_their_kind():
    rows = pd.DataFrame({"bucket": ["test:1"] * 100 + ["test:2"] * 4, "played": [1] * 60 + [0] * 40 + [1] * 4})
    table = fit_table(rows)
    pooled = 64 / 104
    assert table.rates["test:1"] == pytest.approx((60 + SHRINK * pooled) / (100 + SHRINK))
    assert table.rates["test:2"] == pytest.approx((4 + SHRINK * pooled) / (4 + SHRINK))   # 4/4 pulled well below 1
    assert table.counts == {"test:1": 100, "test:2": 4}


REPORTS = pd.DataFrame({
    "season": [2025, 2025, 2025], "updated_date": pd.to_datetime(["2025-04-02", "2025-04-09", "2025-04-09"]),
    "player_id": ["a", "a", "b"], "team": ["X", "X", "X"], "kind": ["test", "weeks", "season"],
    "weeks_lo": pd.array([None, 2, None], dtype="Int64"), "weeks_hi": pd.array([None, 3, None], dtype="Int64"),
})


def test_current_reports_take_the_latest_snapshot_while_fresh():
    assert current_reports(REPORTS, "2025-04-12", 2025)["player_id"].tolist() == ["a", "b"]
    assert current_reports(REPORTS, "2025-04-05", 2025)["kind"].tolist() == ["test"]
    assert current_reports(REPORTS, "2025-04-30", 2025).empty                   # 21 days old: stale
    assert current_reports(REPORTS, "2026-04-10", 2026).empty                   # another season's list


def test_apply_sets_covered_games_and_leaves_the_rest_to_the_model():
    chances = pd.DataFrame({"player_id": ["a"] * 5 + ["c"], "game_key": list("pqrstp"), "h": [1, 2, 3, 4, 5, 1],
                            "chance": [0.9] * 6})
    table = InjuryTable({"weeks:out": 0.02, "weeks:range": 0.3, "weeks:after": 0.6})
    out = apply_table(chances, current_reports(REPORTS, "2025-04-12", 2025), table)
    assert out["chance"].tolist() == [0.02, 0.02, 0.3, 0.6, 0.9, 0.9]       # a: out 2-3 weeks; c not listed
    assert out["injury_bucket"].tolist()[:5] == ["weeks:out", "weeks:out", "weeks:range", "weeks:after", None]


def test_table_rows_join_snapshots_to_the_games_ahead():
    cg = pd.DataFrame({"team": ["X"] * 3, "season": [2025] * 3, "game_key": ["g1", "g2", "g3"],
                       "date": pd.to_datetime(["2025-04-05", "2025-04-12", "2025-04-19"])})
    rows = table_rows(REPORTS.iloc[[1]], cg, {("g3", "a")})
    # The 9 April list (out 2-3 weeks) has two games ahead: g2 (h 1) and g3 (h 2), which he played anyway.
    assert rows[["game_key", "h", "bucket", "played"]].values.tolist() == [["g2", 1, "weeks:out", 0],
                                                                          ["g3", 2, "weeks:out", 1]]
