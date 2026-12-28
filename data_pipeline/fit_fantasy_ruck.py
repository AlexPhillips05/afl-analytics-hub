"""A second model set for ruckmen, with the ruck part (fantasy/absences.py): one test, and the retrained models.

A ruckman has 25%+ of his team's recent hitouts, in a team whose named players are known. Test: the current holdout
model (2012-2021) with and without the ruck set, on every ruckman's game of 2022-2026, before the ramp-up. It passes if
the average miss is smaller by >= 2 SE clustered by game. If so both model files gain a ruck set (the live one fitted on
every season) and train_fantasy.py fits one from then on. Otherwise no model file changes. Always writes
data/fantasy_ruck.json. Run it once.

Usage (from the repo root, data_pipeline venv active, after fit_fantasy_absences.py):
    python data_pipeline/fit_fantasy_ruck.py
"""
import json
import sys
from contextlib import closing
from dataclasses import replace
from datetime import date

from db.connection import connect
from db.player_matches import read_player_matches
from fantasy.absence_gate import clustered_diff, situations
from fantasy.absences import ruckman_rows
from fantasy.artifact import FantasyModel, load, save
from fantasy.evaluate import MIN_Z
from fantasy.features import build_features
from fantasy.load import games_frame
from fantasy.scoring import STATS
from fantasy.training import DEV_LAST, HOLDOUT_FIRST, HOLDOUT_LAST, fit_ruck, trainable
from train_fantasy import HOLDOUT_MODEL_PATH, MODEL_PATH, RUCK_PATH, win_probabilities


def with_ruck(model: FantasyModel, features, index) -> FantasyModel:
    kinds = {s: model.rates[s].kind for s in STATS}
    return replace(model, ruck=fit_ruck(features, index, model.tog.kind, kinds, model.settings.parts),
                   version=f"{model.version}+ruck-{date.today().isoformat()}")


def main() -> int:
    if RUCK_PATH.exists():
        print(f"{RUCK_PATH.name} exists: the test has been run. Running it again is a new look at the same seasons.",
              file=sys.stderr)
        return 1
    current, live = load(HOLDOUT_MODEL_PATH), load(MODEL_PATH)
    if current.mode != "per_stat" or current.ruck is not None or live.ruck is not None:
        print("This script needs per-stat models without a ruck set.", file=sys.stderr)
        return 1
    with closing(connect()) as conn:
        f = build_features(games_frame(read_player_matches(conn), win_probabilities(conn)), current.settings)
    ok = trainable(f)
    candidate = with_ruck(current, f, f.index[ok & (f["season"] <= DEV_LAST)])
    h = f[ok & f["season"].between(HOLDOUT_FIRST, HOLDOUT_LAST)]
    before, after = current.expected(h)["expected_score"], candidate.expected(h)["expected_score"]
    rucks = ruckman_rows(h)
    if not (before[~rucks] == after[~rucks]).all():
        raise SystemExit("The ruck set changed a player who isn't a ruckman: nothing scored or saved")
    r, b, a = h[rucks], before[rucks], after[rucks]
    diff, se = clustered_diff(a, b, r["fantasy_points"], r["game_key"])
    passed = bool(diff < -MIN_Z * se)
    report = {"run": date.today().isoformat(), "rows": len(r), "other_rows": int((~rucks).sum()),
              "diff": diff, "se": se, "passed": passed, "situations": situations(r, b, a),
              "per_season": {int(s): situations(g, b.loc[g.index], a.loc[g.index])["all"]
                             for s, g in r.groupby("season")},
              "adopted": False}
    RUCK_PATH.write_text(json.dumps(report, indent=2))      # the one result is kept whatever happens next
    print(json.dumps(report, indent=2))
    if passed:
        final = with_ruck(live, f, f.index[ok])
        save(candidate, HOLDOUT_MODEL_PATH)
        save(final, MODEL_PATH)
        RUCK_PATH.write_text(json.dumps({**report, "adopted": True}, indent=2))
        print(f"Saved {HOLDOUT_MODEL_PATH.name} ({candidate.version}) and {MODEL_PATH.name} ({final.version})")
    print(f"Ruck set: {'ADOPTED' if passed else 'NOT adopted (no model changed)'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
