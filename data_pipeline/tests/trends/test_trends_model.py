import numpy as np
import pandas as pd
import pytest

from fantasy.evaluate import paired_diff
from trends.measures import MEASURES, MODEL_MEASURES
from trends.model import (INPUTS, Ridge, TrendsModel, choose_alpha, clustered_diff, design, drivers, fit_ridge, gate,
                          holdout_report, load_model, save_model, score, unusual, walk_forward)


def _rows(n, seed=0, cba_effect=0.0):
    """Synthetic trend rows; the target depends on the CBA-share gap only (plus noise)."""
    rng = np.random.default_rng(seed)
    data = {"player_id": [f"p{i}" for i in range(n)], "team": "Sydney", "games": rng.integers(8, 20, n),
            "line": rng.choice(["back", "mid", "ruck", "forward"], n)}
    for m in MEASURES:
        base = rng.uniform(0.1, 0.6, n) if m.endswith("share") else rng.uniform(50, 100, n)
        data[f"season_{m}"] = base
        data[f"recent_{m}"] = base + rng.normal(0, 0.1 if m.endswith("share") else 8, n)
    rows = pd.DataFrame(data)
    gap = rows["recent_cba_share"] - rows["season_cba_share"]
    target = cba_effect * gap + rng.normal(0, 3, n)
    return rows, target


def _frame(seasons=(2021, 2022, 2023), n=3000, cba_effect=60.0):
    parts = []
    for i, s in enumerate(seasons):
        rows, target = _rows(n, seed=i, cba_effect=cba_effect)
        parts.append(design(rows).assign(season=s, after_round=5, player_id=rows["player_id"], target=target))
    return pd.concat(parts, ignore_index=True)


def test_design_columns_and_missing_gaps_read_as_zero():
    rows, _ = _rows(5)
    rows.loc[0, "recent_kick_in_share"] = np.nan
    X = design(rows)
    assert list(X.columns) == list(INPUTS) and X.loc[0, "gap_kick_in_share"] == 0.0
    assert set(X["line_back"].unique()) <= {0.0, 1.0}


def test_ridge_recovers_a_linear_effect_and_shrinks_with_alpha():
    rng = np.random.default_rng(1)
    X = rng.normal(size=(2000, 3))
    y = 5 + 2 * X[:, 0] - X[:, 1] + rng.normal(0, 0.1, 2000)
    fit = fit_ridge(X, y, 0.1)
    assert fit.predict(fit.mean[None, :])[0] == pytest.approx(y.mean())
    assert fit.predict(np.array([[1.0, 0, 0]]))[0] - fit.predict(np.zeros((1, 3)))[0] == pytest.approx(2, abs=0.05)
    big = fit_ridge(X, y, 1e6)
    assert abs(big.coef).max() < abs(fit.coef).max() / 10


def test_gate_passes_with_a_real_role_signal_and_fails_without():
    frame = _frame()
    alpha, maes = choose_alpha(frame, (2022, 2023))
    assert alpha in maes and len(maes) == 4
    passed, report = gate(frame, (2022, 2023), alpha)
    assert passed and report["vs_zero"]["diff"] < 0 and report["vs_points"]["diff"] < 0
    assert report["clusters"] == 6000 and report["vs_zero"]["se_by_row"] > 0 and report["vs_points"]["se_by_row"] > 0
    noise = _frame(cba_effect=0.0)
    assert not gate(noise, (2022, 2023), choose_alpha(noise, (2022, 2023))[0])[0]


def test_walk_forward_only_trains_on_earlier_seasons():
    frame = _frame()
    pred = walk_forward(frame, (2022, 2023), 1.0)
    assert set(frame.loc[pred.index, "season"]) == {2022, 2023}


def test_holdout_report_has_both_baselines_and_top_movers():
    rep = holdout_report(_frame(), _frame(seasons=(2024, 2025)), 1.0)
    assert rep["rows"] == 6000 and rep["vs_zero"]["diff"] < 0 and rep["vs_points"]["diff"] < 0
    assert rep["vs_zero"]["se"] > 0 and rep["vs_zero"]["se_by_row"] > 0 and rep["vs_points"]["se_by_row"] > 0
    assert rep["top20"]["model"]["risers"] > rep["top20"]["points_gap"]["risers"]


def test_unusual_and_drivers():
    rows, _ = _rows(2)
    rows.loc[0, ["season_cba_share", "recent_cba_share"]] = [0.1, 0.6]
    rows.loc[0, ["season_fantasy_points", "recent_fantasy_points"]] = [80.0, 84.0]
    sd = {m: (0.1 if m.endswith("share") else 8.0) for m in MODEL_MEASURES}
    signed, z = unusual(rows, sd)
    assert signed[0] == pytest.approx(5.0) and z.shape == (2, len(MODEL_MEASURES))
    contrib = np.array([[1.0, 0.0, 6.0, 0.0, -2.0], [-1.0, -3.0, 0.0, 0.0, 0.0]])
    out = drivers(rows, contrib, np.array([1.0, -1.0]))
    assert [d["measure"] for d in out[0]] == ["cba_share"]                   # 1.0 < half of 6.0: no second
    assert out[0][0]["season"] == 0.1 and out[0][0]["recent"] == 0.6
    assert [d["measure"] for d in out[1]] == ["time_on_ground"]              # falling: the most negative first
    contrib2 = np.array([[4.0, 0.0, 6.0, 0.0, 0.0]])
    assert [d["measure"] for d in drivers(rows.iloc[:1], contrib2, np.array([1.0]))[0]] == [
        "cba_share", "fantasy_points"]                                       # 4 >= half of 6: a second driver


def test_score_uses_the_model_in_season_and_size_preseason(tmp_path):
    frame = _frame()
    sd = {m: float(frame[f"gap_{m}"].std()) for m in MODEL_MEASURES}
    fits = {w: fit_ridge(frame[list(INPUTS)], frame["target"], 1.0) for w in (3, 5, 8)}
    model = TrendsModel(1.0, fits, {w: sd for w in (3, 5, 8)}, True, "test")
    rows, _ = _rows(10)
    live = score(model, rows, 5, preseason=False)
    assert live["impact"].notna().all() and len(live["drivers"]) == 10
    pre = score(model, rows, 5, preseason=True)
    assert pre["impact"].isna().all() and (np.sign(pre["unusual"]) != 0).all()
    off = score(TrendsModel(1.0, fits, model.gap_sd, False, "test"), rows, 5, preseason=False)
    assert off["impact"].isna().all()
    save_model(model, tmp_path / "m.joblib")
    assert load_model(tmp_path / "m.joblib").alpha == 1.0


def _clustered_inputs(n=2000, seed=3):
    rng = np.random.default_rng(seed)
    actual = rng.normal(0, 5, n)
    return actual + rng.normal(0, 3, n), np.zeros(n), actual


def test_clustered_diff_matches_by_row_with_one_row_per_cluster():
    cand, base, actual = _clustered_inputs()
    d, se = clustered_diff(cand, base, actual, np.arange(len(actual)))
    d0, se0 = paired_diff(cand, base, actual)
    assert d == pytest.approx(d0) and se == pytest.approx(se0, rel=0.02)


def test_clustered_diff_ignores_duplicated_rows_within_a_cluster_but_by_row_shrinks():
    cand, base, actual = _clustered_inputs()
    ids = np.arange(len(actual))
    d, se = clustered_diff(cand, base, actual, ids)
    d2, se2 = clustered_diff(np.tile(cand, 2), np.tile(base, 2), np.tile(actual, 2), np.tile(ids, 2))
    assert d2 == pytest.approx(d) and se2 == pytest.approx(se, rel=0.02)
    _, by_row = paired_diff(np.tile(cand, 2), np.tile(base, 2), np.tile(actual, 2))
    assert by_row == pytest.approx(se / np.sqrt(2), rel=0.05)


def test_gate_uses_the_player_season_clustered_se():
    frame = _frame()
    frame["player_id"] = [f"q{i // 50}" for i in range(len(frame))]       # 50 neighbouring rows per player-season
    _, report = gate(frame, (2022, 2023), 1.0)
    assert report["clusters"] < report["rows"] and report["clusters"] == len(set(frame.loc[frame["season"] > 2021].pipe(
        lambda f: f["player_id"] + "|" + f["season"].astype(str))))
    assert report["vs_zero"]["se"] != pytest.approx(report["vs_zero"]["se_by_row"], rel=1e-6)


def test_unusual_gives_zero_for_a_measure_with_a_bad_sd():
    rows, _ = _rows(3)
    sd = {m: (0.1 if m.endswith("share") else 8.0) for m in MODEL_MEASURES}
    sd[MODEL_MEASURES[0]], sd[MODEL_MEASURES[1]] = 0.0, float("nan")
    signed, z = unusual(rows, sd)
    assert np.isfinite(signed).all() and np.isfinite(z).all()
    assert (z[:, 0] == 0).all() and (z[:, 1] == 0).all()


def test_gap_sds_shares_use_only_involved_players():
    from trends.model import gap_sds
    n = 1000
    rng = np.random.default_rng(5)
    involved = np.arange(n) < 100
    season = np.where(involved, 0.2, 0.0)
    recent = np.where(involved, 0.2 + rng.normal(0, 0.1, n), 0.0)
    rows = pd.DataFrame({"season_fantasy_points": 80.0, "recent_fantasy_points": 80.0 + rng.normal(0, 10, n),
                         "season_time_on_ground": 0.8, "recent_time_on_ground": 0.8 + rng.normal(0, 0.05, n)})
    for m in ("cba_share", "kick_in_share", "hitout_share"):
        rows[f"season_{m}"], rows[f"recent_{m}"] = season, recent
    sds = gap_sds(rows)
    assert sds["cba_share"] == pytest.approx(np.std((recent - season)[involved], ddof=1))
    assert sds["cba_share"] > 3 * np.std(recent - season, ddof=1)
    assert sds["fantasy_points"] == pytest.approx((rows.recent_fantasy_points - 80.0).std())


def _adopted_model(coef_gap=1.0, intercept=5.0):
    """A hand-built adopted model: every gap input has slope coef_gap per SD, the intercept lifts impact above 0."""
    k = len(INPUTS)
    coef = np.zeros(k)
    coef[:len(MODEL_MEASURES)] = coef_gap
    fit = Ridge(np.zeros(k), np.full(k, 2.0), coef, intercept)
    sd = {m: 2.0 for m in MODEL_MEASURES}
    return TrendsModel(1.0, {5: fit}, {5: sd}, True, "test")


def _flat_row(gaps: dict):
    rows, _ = _rows(1)
    for m in MEASURES:
        rows[f"recent_{m}"] = rows[f"season_{m}"]
    for m, g in gaps.items():
        rows[f"recent_{m}"] = rows[f"season_{m}"] + g
    return rows


def test_gap_contributions_are_slope_times_gap_with_no_centring():
    fit = _adopted_model().fits[5]
    X = np.zeros((1, len(INPUTS)))
    X[0, 0] = 3.0
    c = fit.gap_contributions(X)
    assert c.shape == (1, len(MODEL_MEASURES))
    assert c[0, 0] == pytest.approx(3.0 * 1.0 / 2.0) and (c[0, 1:] == 0).all()


def test_adopted_zero_gaps_have_no_drivers():
    out = score(_adopted_model(), _flat_row({}), 5, preseason=False)
    assert out["impact"].iloc[0] > 0 and out["drivers"].iloc[0] == []


def test_adopted_driver_contribution_is_slope_times_gap():
    out = score(_adopted_model(), _flat_row({"time_on_ground": 4.0}), 5, preseason=False)
    d = out["drivers"].iloc[0]
    assert [x["measure"] for x in d] == ["time_on_ground"] and d[0]["contribution"] == pytest.approx(2.0)


def test_adopted_riser_with_only_negative_gaps_has_unusual_zero():
    out = score(_adopted_model(), _flat_row({"time_on_ground": -4.0}), 5, preseason=False)
    assert out["impact"].iloc[0] > 0 and out["unusual"].iloc[0] == 0


def test_adopted_unusual_takes_the_largest_gap_in_the_impacts_direction():
    out = score(_adopted_model(), _flat_row({"time_on_ground": -10.0, "fantasy_points": 4.0}), 5, preseason=False)
    assert out["impact"].iloc[0] > 0 and out["unusual"].iloc[0] == pytest.approx(2.0)   # +4 / SD 2, not -10 / 2
