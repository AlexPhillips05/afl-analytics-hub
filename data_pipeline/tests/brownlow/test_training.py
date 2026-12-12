import numpy as np
import pandas as pd
import pytest

from brownlow import training
from brownlow.artifact import BrownlowModel, load, save
from brownlow.features import CANDIDATE_GROUPS, CORE
from brownlow.training import fit, oof_log_probs, select_alpha, select_groups


def _rows(seasons=range(2012, 2018), games=30, players=12, seed=0):
    """Synthetic training rows: votes depend on z_disposals and cv_10 only; every other feature is noise."""
    rng = np.random.default_rng(seed)
    columns = CORE + [c for cols in CANDIDATE_GROUPS.values() for c in cols]
    frames = []
    for season in seasons:
        for g in range(games):
            X = rng.normal(size=(players, len(columns)))
            f = pd.DataFrame(X, columns=columns)
            s = 1.5 * f["z_disposals"] + 1.0 * f["cv_10"]
            votes = np.zeros(players, dtype=int)
            remaining = list(range(players))
            for level in (3, 2, 1):
                w = np.exp(s.iloc[remaining].to_numpy())
                pick = rng.choice(len(remaining), p=w / w.sum())
                votes[remaining.pop(pick)] = level
            f["brownlow_votes"] = votes
            f["match_id"] = f"{season}-{g}"
            f["season"] = season
            frames.append(f)
    return pd.concat(frames, ignore_index=True)


VAL = (2015, 2016, 2017)


def test_out_of_fold_scores_one_value_per_validation_game():
    ll = oof_log_probs("plackett_luce", 0.001, _rows(), CORE, VAL)
    assert ll.shape == (90,) and np.all(ll < 0)


def test_noise_groups_are_not_kept_and_a_constant_group_never_is():
    rows = _rows()
    rows["captain"] = 0.0
    columns, best, steps = select_groups(rows, VAL)
    assert not steps[-1].kept and "captain" not in columns
    assert [s.group for s in steps] == list(CANDIDATE_GROUPS)
    assert columns[:len(CORE)] == CORE
    assert sum(s.kept for s in steps) <= 2          # pure-noise groups rarely help out of sample
    assert best == pytest.approx(max([s.cv_log_prob for s in steps if s.kept], default=best))


def test_select_alpha_returns_a_grid_value():
    alpha, ll = select_alpha("ordinal", _rows(), CORE, VAL)
    assert alpha in training.ALPHAS and ll.shape == (90,)


def test_artifact_round_trip_predicts(tmp_path):
    rows = _rows(seasons=[2012, 2013])
    model = BrownlowModel("plackett_luce", fit("plackett_luce", 0.001, rows, CORE), CORE, 0.001, (2012, 2013), "v")
    save(model, tmp_path / "m.joblib")
    probs = load(tmp_path / "m.joblib").predict(rows)
    assert probs.shape == (len(rows), 3)
    assert probs.reshape(-1, 12, 3).sum(axis=1) == pytest.approx(np.ones((60, 3)))
    with pytest.raises(ValueError, match="Missing"):
        model.predict(rows.drop(columns=["z_goals"]))
