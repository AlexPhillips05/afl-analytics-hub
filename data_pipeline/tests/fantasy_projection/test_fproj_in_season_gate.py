"""Choosing the in-season step's settings, and its pass marks."""
import numpy as np
import pandas as pd

from fantasy_projection.in_season import InSeason
from fantasy_projection.in_season_gate import gaps, in_top, next_gate, pick, season_gate


def test_a_near_tie_goes_to_the_smaller_share():
    assert pick({InSeason(0.0, 0.0): 8.100, InSeason(0.1, 1.0): 8.0030, InSeason(0.1, 3.0): 8.0010,
                 InSeason(0.15, 0.0): 8.0000}) == InSeason(0.1, 3.0)


def _rows(better=True, n=600, seed=0):
    rng = np.random.default_rng(seed)
    out = pd.DataFrame({"player_id": [f"p{i % 120}" for i in range(n)], "season": [2022 + i % 5 for i in range(n)],
                        "after_round": rng.integers(1, 20, n), "prior": rng.integers(0, 60, n),
                        "actual": rng.normal(70, 12, n)})
    miss = rng.normal(0, 8, n)
    out["old"] = out["actual"] + miss
    out["new"] = out["actual"] + miss * (0.8 if better else 1.2)
    return out.assign(top=in_top(out))


def test_season_gate_passes_a_better_projection_and_fails_a_worse_one():
    good, bad = season_gate(_rows()), season_gate(_rows(better=False))
    assert good["passed"] and all(good["checks"].values())
    assert not bad["passed"] and not bad["checks"]["better"] and not bad["checks"]["seasons"]


def test_season_gate_fails_when_one_stage_gets_worse():
    rows = _rows()
    late = rows["after_round"] >= 10
    rows.loc[late, "new"] = rows.loc[late, "actual"] + 1.5 * (rows.loc[late, "old"] - rows.loc[late, "actual"])
    assert not season_gate(rows)["checks"]["stages"]


def test_next_gate_needs_the_ranges_to_hold():
    rows = _rows().rename(columns={"after_round": "round_number"})
    assert next_gate(rows, 0.80)["passed"] and not next_gate(rows, 0.70)["passed"]


def test_gaps_says_which_projection_was_closer():
    rows = pd.DataFrame({"round_number": [4, 4, 4], "next": [80.0, 90.0, 70.0], "season_avg": [70.0, 91.0, 80.0],
                         "actual": [72.0, 60.0, 90.0], "next_five": [71.0, 60.0, 71.0],
                         "reason": ["none", "none", "role"]})
    out = gaps(rows, rounds=(4,))[0]
    assert (out["players"], out["mean_gap"], out["five_plus"], out["ten_plus"]) == (3, 7.0, 2 / 3, 2 / 3)
    assert out["by_reason"]["none"] == {"players": 1, "season_closer_next": 1.0, "season_closer_five": 1.0}
    assert out["by_reason"]["role"] == {"players": 1, "season_closer_next": 1.0, "season_closer_five": 0.0}


def test_a_changed_role_keeps_his_next_game_projection():
    from fit_fantasy_in_season import towards
    rows = pd.DataFrame({"old": [80.0] * 5, "season_avg": [100.0, 100.0, np.nan, 100.0, 100.0],
                         "reason": ["none", "role", "none", "ruck", "bench"]})
    assert towards(rows, 0.1).tolist() == [82.0, 80.0, 80.0, 80.0, 82.0]


def test_five_ahead_starts_with_this_game_and_stays_in_the_season():
    from fit_fantasy_in_season import five_ahead
    games = pd.DataFrame({"player_id": "a", "game_key": list("1234567"), "season": [2025] * 6 + [2026],
                          "is_final": [False] * 5 + [True, False], "fantasy_points": [10.0, 20, 30, 40, 50, 999, 999],
                          "date": pd.date_range("2025-08-01", periods=7, freq="7D")})
    out = five_ahead(games)
    assert out.tolist()[:3] == [30.0, 35.0, 40.0] and out[3:].isna().all()


def test_the_top_is_ranked_before_anyone_is_left_out():
    rows = pd.DataFrame({"season": 2022, "after_round": [3] * 60 + [4] * 2, "old": [*range(60), 1.0, 2.0]})
    flags = in_top(rows)
    assert flags[:60].tolist() == [False] * 10 + [True] * 50 and flags[60:].all()
    scored = _rows().assign(top=False)
    scored.loc[:9, "top"] = True
    assert season_gate(scored)["top"]["rows"] == 10


def test_the_early_mark_is_rounds_2_to_6_and_the_first_two_count_only_overall():
    rows = _rows().rename(columns={"after_round": "round_number"})
    rows["round_number"] = [i % 10 for i in range(len(rows))]
    out = next_gate(rows, 0.80)
    assert (out["all"]["rows"], out["early"]["rows"], out["later"]["rows"]) == (600, 300, 180)
