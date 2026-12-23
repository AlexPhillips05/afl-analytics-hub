# data_pipeline/fit_fantasy_ramp.py
"""Fit the return ramp-up (spec 5) on spec 1's out-of-fold expected scores.

Walk-forward CV as train_fantasy.py (validation seasons 2015-2019 and 2021; 2020 trains only), with the holdout model's
feature settings and model kinds. Each game is labelled by the player's state before it (fantasy/ramp.py); factors are
fitted on 2015-2018 and gated on 2019 and 2021. Saves data/fantasy_ramp.joblib, adopted only if the gate passes (else
every factor reads 1). Several minutes (one out-of-fold pass per stat).

Usage (from the repo root, data_pipeline venv active; after train_fantasy.py):
    python data_pipeline/fit_fantasy_ramp.py
"""
import json
import sys
from contextlib import closing
from dataclasses import replace

from db.connection import connect
from db.player_matches import read_player_matches
from fantasy.artifact import load as load_model
from fantasy.features import build_features
from fantasy.load import games_frame
from fantasy.ramp import RAMP_PATH, fit_ramp, gate_ramp, ramp_buckets, save_ramp
from fantasy.training import oof_expected_scores
from train_fantasy import HOLDOUT_MODEL_PATH, win_probabilities

FIT = (2015, 2016, 2017, 2018)
GATE = (2019, 2021)


def main() -> int:
    model = load_model(HOLDOUT_MODEL_PATH)
    if model.mode != "per_stat":
        print(f"The holdout model's mode is {model.mode!r}: this script fits on per-stat out-of-fold scores.",
              file=sys.stderr)
        return 1
    with closing(connect()) as conn:
        pm = read_player_matches(conn)
        win = win_probabilities(conn)
    f = build_features(games_frame(pm, win), model.settings)
    expected = oof_expected_scores(model, f)
    rows = f.loc[expected.index]
    buckets = ramp_buckets(f).loc[expected.index]
    fit_m, gate_m = rows["season"].isin(FIT).to_numpy(), rows["season"].isin(GATE).to_numpy()
    actual = rows["fantasy_points"].to_numpy(float)
    table = fit_ramp(buckets[fit_m], expected.to_numpy()[fit_m], actual[fit_m])
    passed, gate = gate_ramp(table, buckets[gate_m], expected.to_numpy()[gate_m], actual[gate_m])
    table = replace(table, adopted=passed,
                    report={**table.report, "gate": gate, "fit_seasons": list(FIT), "gate_seasons": list(GATE)})
    save_ramp(table, RAMP_PATH)
    print(json.dumps(table.report, indent=2, default=float))
    print(f"Factors {table.factors}: {'adopted' if passed else 'NOT adopted (every factor reads 1)'}")
    print(f"Saved {RAMP_PATH.name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
