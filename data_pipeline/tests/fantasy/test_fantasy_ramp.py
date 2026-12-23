# data_pipeline/tests/fantasy/test_fantasy_ramp.py
import numpy as np
import pandas as pd

from fantasy.ramp import (NO_RAMP, SCALED, RampState, RampTable, advance, apply_ramp, bucket_if_plays,
                          club_schedule, fit_ramp, gate_ramp, load_ramp, ramp_buckets, save_ramp)


def _walk(played, byes=None):
    """Buckets of a club's games for one player: played[i] says whether he played club game i."""
    byes = byes or [False] * len(played)
    state, out = RampState(), []
    for p, b in zip(played, byes):
        out.append(bucket_if_plays(state, b) if p else "-")
        state = advance(state, p)
    return out


def test_first_game_then_nothing():
    assert _walk([True, True, True]) == ["first", None, None]


def test_misses_before_his_first_game_are_not_an_absence():
    assert _walk([False, False, False, False, True, True]) == ["-", "-", "-", "-", "first", None]


def test_short_breaks_one_or_two_missed_or_a_bye():
    assert _walk([True, False, True, True]) == ["first", "-", "short", None]
    assert _walk([True, False, False, True]) == ["first", "-", "-", "short"]
    assert _walk([True, True, True], byes=[False, True, False]) == ["first", "short", None]


def test_long_absence_ramps_over_five_games():
    played = [True, False, False, False, True, True, True, True, True, True]
    assert _walk(played) == ["first", "-", "-", "-", "long_1", "long_2", "long_3", "long_4_5", "long_4_5", None]


def test_ramp_takes_precedence_over_a_short_break():
    played = [True, False, False, False, True, False, True, True]
    assert _walk(played) == ["first", "-", "-", "-", "long_1", "-", "long_2", "long_3"]


def test_run_is_capped_and_state_unchanged_before_he_starts():
    assert advance(RampState(), False) == RampState()
    s = RampState(True, 0, 0)
    for _ in range(6):
        s = advance(s, False)
    assert s == RampState(True, 3, 0)


def _games(rows):
    return pd.DataFrame(rows, columns=["player_id", "team", "season", "game_key", "date", "is_final", "played"])


def test_club_schedule_marks_games_after_a_bye():
    g = _games([("p", "A", 2025, "g1", pd.Timestamp("2025-03-01"), False, True),
                ("p", "A", 2025, "g2", pd.Timestamp("2025-03-08"), False, True),
                ("p", "A", 2025, "g3", pd.Timestamp("2025-03-22"), False, True),
                ("p", "A", 2025, "f1", pd.Timestamp("2025-09-01"), True, True)])
    s = club_schedule(g)
    assert s["game_key"].tolist() == ["g1", "g2", "g3"]          # finals left out
    assert s["after_bye"].tolist() == [False, False, True]


def test_ramp_buckets_label_played_and_upcoming_rows():
    d = [pd.Timestamp("2025-03-01") + pd.Timedelta(days=7 * i) for i in range(6)]
    rows = [("q", "A", 2025, f"g{i}", d[i], False, True) for i in range(6)]          # teammate plays every game
    rows += [("p", "A", 2025, "g0", d[0], False, True)]                              # p: plays g0, misses g1-g3
    rows += [("p", "A", 2025, "g4", d[4], False, True), ("p", "A", 2025, "g5", d[5], False, False)]  # g5 upcoming
    rows += [("p", "A", 2025, "f1", pd.Timestamp("2025-09-01"), True, True)]
    g = _games(rows)
    b = ramp_buckets(g)
    p = g["player_id"] == "p"
    assert b[p].tolist() == ["first", "long_1", "long_2", None]                       # the final has no bucket
    assert b[g["player_id"] == "q"].tolist() == ["first", None, None, None, None, None]


def test_a_new_season_starts_fresh():
    d = [pd.Timestamp("2024-08-01"), pd.Timestamp("2025-03-01"), pd.Timestamp("2025-03-08")]
    g = _games([("p", "A", 2024, "a", d[0], False, True), ("p", "A", 2025, "b", d[1], False, True),
                ("p", "A", 2025, "c", d[2], False, True)])
    assert ramp_buckets(g).tolist() == ["first", "first", None]


def _fit_rows(seed=0, n=4000):
    rng = np.random.default_rng(seed)
    buckets = pd.Series(rng.choice([None, "short", "long_1"], n, p=[0.8, 0.1, 0.1]), dtype=object)
    expected = rng.uniform(40, 110, n)
    true = buckets.map({"short": 1.0, "long_1": 0.85}).fillna(1.0).to_numpy()
    actual = expected * 0.97 * true + rng.normal(0, 3, n)     # overall ratio 0.97 is removed from the factors
    return buckets, expected, actual


def test_fit_keeps_a_real_ramp_and_drops_a_bucket_with_none():
    table = fit_ramp(*_fit_rows())
    assert abs(table.factors["long_1"] - 0.85) < 0.02
    assert table.factors["short"] == 1.0                  # not below 1 by 2 SE: no penalty
    assert table.factors["long_3"] == 1.0                 # no rows
    assert table.report["buckets"]["long_1"]["kept"] is True


def test_factor_and_multipliers():
    t = RampTable({"long_1": 0.9})
    assert t.factor("long_1") == 0.9 and t.factor("short") == 1.0 and t.factor(None) == 1.0
    assert t.multipliers(pd.Series(["long_1", None], dtype=object)).tolist() == [0.9, 1.0]
    assert RampTable({"long_1": 0.9}, adopted=False).factor("long_1") == 1.0
    assert NO_RAMP.factor("first") == 1.0


def test_gate_passes_a_real_ramp_and_fails_no_ramp():
    buckets, expected, actual = _fit_rows(seed=1)
    passed, report = gate_ramp(fit_ramp(*_fit_rows()), buckets, expected, actual)
    assert passed and report["diff"] < 0
    passed, _ = gate_ramp(RampTable({}), buckets, expected, actual)
    assert not passed


def test_apply_scales_score_stats_and_percentiles_not_tog():
    preds = pd.DataFrame({c: [10.0, 20.0] for c in SCALED} | {"expected_tog": [80.0, 70.0]})
    out = apply_ramp(preds, np.array([0.5, 1.0]))
    assert out["expected_score"].tolist() == [5.0, 20.0] and out["kicks"].tolist() == [5.0, 20.0]
    assert out["expected_tog"].tolist() == [80.0, 70.0] and preds["expected_score"].tolist() == [10.0, 20.0]


def test_save_and_load(tmp_path):
    assert load_ramp(tmp_path / "missing.joblib") is NO_RAMP
    save_ramp(RampTable({"first": 0.95}), tmp_path / "r.joblib")
    assert load_ramp(tmp_path / "r.joblib").factor("first") == 0.95
