"""Chance of playing, second version (spec 2026-12-30-fantasy-projection-level; the first, "v3", failed). Terms, and
whether each club game's chances are shifted to add up to the players a club fields, are chosen on 2013-2021; the choice
is refitted there and scored once on 2022-2026 against the model in use. Writes data/fantasy_availability_v4.json; if
every pass mark holds, the replay's calibration gets the new model (replay_fantasy_season.py then refits it for live).
Run it once (~1 min).

Usage (from the repo root, data_pipeline venv active):
    python data_pipeline/fit_fantasy_availability.py
"""
import json
import sys
from contextlib import closing
from datetime import date

import numpy as np
import pandas as pd
from joblib import Parallel, delayed

from db.connection import connect
from db.fantasy_lists import read_club_lists, read_dates_of_birth
from db.player_matches import read_player_matches
from fantasy.load import games_frame
from fantasy_projection.availability import (AvailabilityModel, _estimator, _row_loss, design, fill_places, gate_terms,
                                             training_frame)
from fantasy_projection.calibration import FIT_PATH, load, save
from fantasy_projection.level import players_per_club
from fantasy_projection.replay import AVAILABILITY_FIT, AVAILABILITY_VAL, REPLAY_SEASONS

REPORT_PATH = FIT_PATH.parent / "fantasy_availability_v4.json"
JOBS = 4
CHOICE_TERMS = ("v2", "v3", "v4")
CHOICE_SCORED = (2019, 2021)      # not 2020 (17 rounds); fitted on 2013-2018
SHIFTS = ("none", "league", "club")


def shifted(chance: np.ndarray, rows: pd.DataFrame, shift: str) -> np.ndarray:
    """Chances after the shift: none, one per round ahead for the league, or one per club game."""
    if shift == "none":
        return chance
    places = rows["season"].map(players_per_club).to_numpy(float)
    group = rows["season"].astype(str) + "|" + rows["as_of_round"].astype(str) + "|" + rows["h"].astype(str)
    club = group + "|" + rows["team"].astype(str)
    if shift == "league":
        places = places * club.groupby(group).transform("nunique").to_numpy(float)
    return fill_places(chance, (club if shift == "club" else group).to_numpy(), places)


def fitted(rows: pd.DataFrame, terms: str):
    return _estimator().fit(design(rows, terms), rows["played"])


def predicted(estimator, rows: pd.DataFrame, terms: str, shift: str) -> np.ndarray:
    return shifted(estimator.predict_proba(design(rows, terms))[:, 1], rows, shift)


def main() -> int:
    if REPORT_PATH.exists():
        print(f"{REPORT_PATH.name} exists: the test has been run. Running it again is a new look.", file=sys.stderr)
        return 1
    cal = load(FIT_PATH)
    old = cal.availability
    if getattr(old, "terms", "v1") != "v2":
        print("The model in use isn't v2: nothing to compare against.", file=sys.stderr)
        return 1
    with closing(connect()) as conn:
        games = games_frame(read_player_matches(conn), {})
        lists, dob = read_club_lists(conn), read_dates_of_birth(conn)
    fit_seasons = (*AVAILABILITY_FIT, *AVAILABILITY_VAL)
    frames = dict(zip((*fit_seasons, *REPLAY_SEASONS), Parallel(n_jobs=JOBS)(
        delayed(training_frame)(games[games["season"] <= s], lists, dob, (s,), old.half_life)
        for s in (*fit_seasons, *REPLAY_SEASONS))))

    early = pd.concat([frames[s] for s in fit_seasons if s < min(CHOICE_SCORED)], ignore_index=True)
    scored = pd.concat([frames[s] for s in CHOICE_SCORED], ignore_index=True)
    y, choice = scored["played"].to_numpy(float), {}
    for terms in CHOICE_TERMS:
        estimator = fitted(early, terms)
        for shift in SHIFTS:
            choice[f"{terms} {shift}"] = float(_row_loss(y, predicted(estimator, scored, terms, shift)).mean())
    terms, shift = min(choice, key=choice.get).split()
    print(f"Chosen on {CHOICE_SCORED}: {terms}, shift {shift} (log loss {choice})")

    fit = pd.concat([frames[s] for s in fit_seasons], ignore_index=True)
    test = pd.concat([frames[s] for s in REPLAY_SEASONS], ignore_index=True)
    average = games[~games["is_final"]].groupby(["player_id", "season"])["fantasy_points"].mean()
    test["last_avg"] = average.reindex(pd.MultiIndex.from_arrays([test["player_id"], test["season"] - 1])).to_numpy()
    estimator = fitted(fit, terms)
    result = gate_terms(test, old.chances(test), predicted(estimator, test, terms, shift))
    if shift == "league":                 # the model can only fill club games
        result["passed"] = False
    report = {"run": date.today().isoformat(), "fit": [fit_seasons[0], fit_seasons[-1]],
              "test": [REPLAY_SEASONS[0], REPLAY_SEASONS[-1]], "choice": choice, "terms": terms, "shift": shift, **result}
    REPORT_PATH.write_text(json.dumps(report, indent=2, default=float))
    print(json.dumps(result, indent=2, default=float))
    if result["passed"]:
        cal.availability = AvailabilityModel(old.half_life, estimator, terms, shift == "club")
        save(cal, FIT_PATH)
    print(f"Chance of playing {terms}: {'ADOPTED' if result['passed'] else 'NOT ADOPTED (nothing changed)'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
