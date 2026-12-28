"""Teammate absences in the per-game fantasy model (fantasy/absences.py): which parts to use, one holdout look, and the
retrained models.

Gate: walk-forward on 2019 and 2021 (each trained on earlier seasons only), with the current holdout model's settings
and model kinds; the parts in order, each kept if it lowers the per-game MAE by >= 2 SE clustered by game. Holdout:
the model with the kept parts, trained on 2012-2021, must be no more than 1 SE worse than the current one on 2022-2026.
If so it is saved as the holdout model, refitted on every season as the live model, and train_fantasy.py uses the same
parts from then on. Otherwise no model file changes. Always writes data/fantasy_absences.json. Run it once.

Usage (from the repo root, data_pipeline venv active):
    python data_pipeline/fit_fantasy_absences.py
"""
import json
import sys
from contextlib import closing
from dataclasses import replace
from datetime import date

from db.connection import connect
from db.player_matches import read_player_matches
from fantasy.absence_gate import choose_parts, clustered_diff, situations
from fantasy.artifact import FantasyModel, load, save
from fantasy.features import build_features
from fantasy.load import games_frame
from fantasy.scoring import STATS
from fantasy.training import (DEV_LAST, FIRST_SEASON, HOLDOUT_FIRST, HOLDOUT_LAST, fit_components, oof_expected_scores,
                              trainable)
from train_fantasy import ABSENCES_PATH, HOLDOUT_MODEL_PATH, MODEL_PATH, win_probabilities

GATE = (2019, 2021)


def fitted(model: FantasyModel, features, index, parts, last: int, label: str) -> FantasyModel:
    """`model` refitted on features.loc[index] with `parts`: same settings, kinds and mode."""
    tog, rates, direct, sim, debut = fit_components(features, index, model.tog.kind,
                                                    {s: model.rates[s].kind for s in STATS}, model.direct.kind,
                                                    parts=parts)
    return FantasyModel(replace(model.settings, parts=tuple(parts)), tog, rates, sim, model.mode, direct, debut,
                        (FIRST_SEASON, last),
                        f"fantasy:{model.mode}({FIRST_SEASON}-{last})+absences{label}-{date.today().isoformat()}")


def main() -> int:
    if ABSENCES_PATH.exists():
        print(f"{ABSENCES_PATH.name} exists: the gate has been run. Running it again is a new look at the same "
              "seasons.", file=sys.stderr)
        return 1
    current, live = load(HOLDOUT_MODEL_PATH), load(MODEL_PATH)
    if current.mode != "per_stat":
        print(f"The holdout model's mode is {current.mode!r}: this script needs per-stat.", file=sys.stderr)
        return 1
    with closing(connect()) as conn:
        f = build_features(games_frame(read_player_matches(conn), win_probabilities(conn)), current.settings)
    ok = trainable(f)
    scores: dict[tuple, object] = {}

    def score(parts):
        if parts not in scores:
            scores[parts] = oof_expected_scores(current, f, parts, GATE)
        return scores[parts]

    gate_rows = f.loc[score(()).index]
    parts, results = choose_parts(score, gate_rows["fantasy_points"], gate_rows["game_key"])
    report = {"run": date.today().isoformat(), "gate_seasons": list(GATE), "gate": results, "parts": list(parts),
              "gate_situations": situations(gate_rows, score(()), score(parts)), "adopted": False}
    print(json.dumps(report, indent=2))
    ABSENCES_PATH.write_text(json.dumps(report, indent=2))      # the one gate result is kept whatever happens next
    if parts:
        dev = f.index[ok & (f["season"] <= DEV_LAST)]
        h = f.loc[f.index[ok & f["season"].between(HOLDOUT_FIRST, HOLDOUT_LAST)]]
        candidate = fitted(current, f, dev, parts, DEV_LAST, "-holdout")
        before, after = current.expected(h)["expected_score"], candidate.expected(h)["expected_score"]
        diff, se = clustered_diff(after, before, h["fantasy_points"], h["game_key"])
        report["holdout"] = {"rows": len(h), "diff": diff, "se": se, "situations": situations(h, before, after),
                             "per_season": {int(s): situations(g, before.loc[g.index], after.loc[g.index])["all"]
                                            for s, g in h.groupby("season")}}
        report["adopted"] = bool(diff <= se)
        print(json.dumps(report["holdout"], indent=2))
        # Kept if the refit below fails: scored, but nothing adopted yet.
        ABSENCES_PATH.write_text(json.dumps({**report, "adopted": False, "passed": report["adopted"]}, indent=2))
    if report["adopted"]:
        last = int(f.loc[ok, "season"].max())
        final = fitted(live, f, f.index[ok], parts, last, "")
        save(candidate, HOLDOUT_MODEL_PATH)
        save(final, MODEL_PATH)
        print(f"Saved {HOLDOUT_MODEL_PATH.name} ({candidate.version}) and {MODEL_PATH.name} ({final.version})")
    ABSENCES_PATH.write_text(json.dumps(report, indent=2))
    print(f"Parts {list(parts) or 'none'}: {'ADOPTED' if report['adopted'] else 'NOT adopted (no model changed)'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
