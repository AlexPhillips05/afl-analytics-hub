"""The ruckmen's model set, and the script that tests it once (synthetic data throughout)."""
import json

import numpy as np
import pandas as pd
import pytest

import fit_fantasy_ruck as script
import train_fantasy
from fantasy.absences import ruckman_rows
from fantasy.artifact import FantasyModel, load, save
from fantasy.features import FeatureSettings, build_features
from fantasy.load import combine, upcoming_frame
from fantasy.scoring import STATS
from fantasy.training import fit_components, fit_ruck, oof_expected_scores, trainable
from tests.fantasy.helpers import synthetic_games

KINDS = {s: "glm" for s in STATS}


@pytest.fixture(scope="module")
def fitted():
    f = build_features(synthetic_games(n_rounds=10))
    index = f.index[trainable(f)]
    tog, rates, direct, sim, debut = fit_components(f, index, "ridge", KINDS, "ridge", oof=False)
    model = FantasyModel(FeatureSettings(), tog, rates, sim, "per_stat", direct, debut, (2024, 2025), "old")
    return f, model, fit_ruck(f, index, "ridge", KINDS, ())


def test_ruckmen_need_a_quarter_of_the_hitouts_and_a_known_team():
    f = pd.DataFrame({"hitout_share": [0.249, 0.25, 0.9, 0.9], "weights_known": [1.0, 1.0, 1.0, 0.0]})
    assert ruckman_rows(f).tolist() == [False, True, True, False]


def test_only_ruckmen_use_the_ruck_set(fitted):
    f, model, ruck = fitted
    rows = f[trainable(f)].sample(frac=1, random_state=0)
    both = FantasyModel(**{**vars(model), "ruck": ruck})
    a, b, m = model.expected(rows), both.expected(rows), ruckman_rows(rows)
    assert 0 < m.sum() < len(m)
    pd.testing.assert_frame_equal(a[~m], b[~m])
    alone = FantasyModel(**{**vars(model), "tog": ruck.tog, "rates": ruck.rates}).expected(rows)
    pd.testing.assert_frame_equal(alone[m], b[m])
    assert ruck.tog.parts == ("ruck",) and not np.allclose(a.loc[m, "hitouts"], b.loc[m, "hitouts"])
    assert np.isfinite(both.predict(rows, 200).to_numpy(float)).all()


def test_a_file_from_before_the_ruck_set_predicts_as_before(fitted, tmp_path):
    f, model, _ = fitted
    old = FantasyModel(**vars(model))
    del old.__dict__["ruck"]
    save(old, tmp_path / "old.joblib")
    pd.testing.assert_frame_equal(load(tmp_path / "old.joblib").expected(f), model.expected(f))


def test_an_unknown_team_uses_the_normal_models(fitted):
    _, model, ruck = fitted
    games = synthetic_games()
    nxt = games[games["game_key"] == "2025-m6"].assign(game_key="next", date=pd.Timestamp(2025, 6, 1))
    roster = nxt[["game_key", "season", "round_number", "is_final", "date", "team", "opponent", "is_home", "player_id",
                  "position", "team_win_prob"]]
    both = FantasyModel(**{**vars(model), "ruck": ruck})

    def projected(r):
        f = build_features(combine(games, upcoming_frame(r))).query("game_key == 'next'")
        return f, model.expected(f), both.expected(f)

    f, a, b = projected(roster)                      # as the season projection's rows: no weights
    assert (f["hitout_share"] >= 0.25).any() and not ruckman_rows(f).any()
    pd.testing.assert_frame_equal(a, b)
    f, a, b = projected(roster.assign(named_weight=1.0))
    assert ruckman_rows(f).sum() == 2 and not a.equals(b)


def test_out_of_fold_scores_use_the_ruck_set_for_ruckmen(fitted):
    f, model, ruck = fitted
    both = FantasyModel(**{**vars(model), "ruck": ruck})
    plain, mixed = (oof_expected_scores(m, f, val_seasons=(2025,)) for m in (model, both))
    with_part = oof_expected_scores(model, f, ("ruck",), (2025,))
    m = ruckman_rows(f.loc[plain.index])
    pd.testing.assert_series_equal(mixed[~m], plain[~m])
    pd.testing.assert_series_equal(mixed[m], with_part[m])


class _Conn:
    def close(self):
        pass


@pytest.fixture
def trial(tmp_path, monkeypatch):
    def start():
        games = synthetic_games(seasons=range(2019, 2027), n_rounds=4)
        for name in ("RUCK_PATH", "HOLDOUT_MODEL_PATH", "MODEL_PATH"):
            monkeypatch.setattr(script, name, tmp_path / name)
        monkeypatch.setattr(script, "connect", _Conn)
        monkeypatch.setattr(script, "read_player_matches", lambda conn: None)
        monkeypatch.setattr(script, "win_probabilities", lambda conn: {})
        monkeypatch.setattr(script, "games_frame", lambda pm, win: games)
        f = build_features(games)
        for path, last in ((script.HOLDOUT_MODEL_PATH, 2021), (script.MODEL_PATH, 2026)):
            index = f.index[trainable(f) & (f["season"] <= last)]
            tog, rates, direct, sim, debut = fit_components(f, index, "ridge", KINDS, "ridge", oof=False)
            save(FantasyModel(FeatureSettings(), tog, rates, sim, "per_stat", direct, debut, (2019, last), "v"), path)
        return tmp_path
    return start


def test_script_adopts_at_2_se_and_runs_once(trial, monkeypatch, capsys):
    path = trial()
    monkeypatch.setattr(script, "clustered_diff", lambda *a: (-0.21, 0.1))
    assert script.main() == 0
    report = json.loads((path / "RUCK_PATH").read_text())
    assert report["adopted"] and set(report["per_season"]) == {str(s) for s in range(2022, 2027)}
    assert report["rows"] == report["situations"]["all"]["rows"] == 40      # two teams' ruck, 4 rounds, 5 seasons
    models = [load(path / n) for n in ("HOLDOUT_MODEL_PATH", "MODEL_PATH")]
    assert all(m.ruck.tog.parts == ("ruck",) and "+ruck-" in m.version for m in models)
    assert script.main() == 1 and "new look" in capsys.readouterr().err


@pytest.mark.parametrize("diff", [-0.19, 0.5])
def test_script_saves_nothing_when_the_test_fails(trial, monkeypatch, diff):
    path = trial()
    before = [(path / n).read_bytes() for n in ("HOLDOUT_MODEL_PATH", "MODEL_PATH")]
    monkeypatch.setattr(script, "clustered_diff", lambda *a: (diff, 0.1))
    assert script.main() == 0
    assert not json.loads((path / "RUCK_PATH").read_text())["adopted"]
    assert before == [(path / n).read_bytes() for n in ("HOLDOUT_MODEL_PATH", "MODEL_PATH")]


def test_training_adds_a_ruck_set_only_once_adopted(tmp_path, monkeypatch):
    path = tmp_path / "fantasy_ruck.json"
    monkeypatch.setattr(train_fantasy, "RUCK_PATH", path)
    assert not train_fantasy.ruck_adopted()
    path.write_text(json.dumps({"adopted": True}))
    assert train_fantasy.ruck_adopted()
