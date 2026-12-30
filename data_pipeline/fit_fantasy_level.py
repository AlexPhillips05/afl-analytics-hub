"""League level and half-weight low-minutes games (spec 2026-12-30-fantasy-projection-level, parts 1 and 3): one test.

Each season 2018-2026 is projected from every as-of point by a per-game model trained on earlier seasons only, with the
chance-of-playing model in the replay's calibration. Always writes data/fantasy_level.json and the scored rows; parts
that pass are switched on in the replay's calibration. Run it once, in the background (~10-15 min).

Usage (from the repo root, data_pipeline venv active):
    python data_pipeline/fit_fantasy_level.py
"""
import json
import sys
from contextlib import closing
from dataclasses import replace
from datetime import date

import joblib
import pandas as pd
from joblib import Parallel, delayed

from db.connection import connect
from db.fantasy_lists import read_club_lists, read_dates_of_birth
from db.injuries import read_injury_reports
from db.matches import read_matches
from db.player_matches import read_player_matches
from elo.tuned import STAGE_A_CONFIG
from fantasy.artifact import load as load_model
from fantasy.features import build_features
from fantasy.load import games_frame
from fantasy.ramp import load_ramp
from fantasy.training import fit_before
from fantasy_projection.calibration import FIT_PATH, adjustment, load, save
from fantasy_projection.level_gate import gate_level, gate_low_minutes
from fantasy_projection.replay import MIN_REST_GAMES, FrozenElo
from fantasy_projection.season import adjusted_expected, league_average, rest_average
from replay_fantasy_season import _records
from train_fantasy import HOLDOUT_MODEL_PATH, win_probabilities

REPORT_PATH = FIT_PATH.parent / "fantasy_level.json"
ROWS_PATH = FIT_PATH.parent / "fantasy_level_rows.pkl"
SEASONS = tuple(range(2018, 2027))
JOBS = 4                  # seasons at once (each holds a copy of the games)


def _projected(inputs, adjust, level: bool):
    expected, _ = adjusted_expected(inputs if level else replace(inputs, level_target=None), adjust)
    return rest_average(inputs.chance, expected)


def season_rows(season, model, features, cal, games, lists, dob, elo, reports, ramp) -> tuple[pd.DataFrame, list[dict]]:
    walk = fit_before(model, features, season)
    adjust = adjustment(cal)
    runs = [_records(walk, cal.availability, games, lists, dob, (season,), elo, reports, cal.injury_table, ramp,
                     level=True, low_minutes=low) for low in (False, True)]
    parts, levels = [], []
    for (plain, actual, _), (half, _, _) in zip(*runs):
        frame = plain.players[["player_id", "age", "low_recent"]].assign(
            season=season, after_round=plain.after_round, base=_projected(plain, adjust, False),
            level=_projected(plain, adjust, True), low_base=_projected(half, adjust, False),
            low_level=_projected(half, adjust, True))
        parts.append(frame.merge(actual, on="player_id", how="left"))
        levels.append({"season": season, "after_round": plain.after_round, "target": plain.level_target,
                       "average": league_average(plain, adjust)})
    rows = pd.concat(parts, ignore_index=True)
    rows = rows[(rows["rest_games"] >= MIN_REST_GAMES) & rows["base"].notna()]
    return rows.assign(actual=rows["rest_points"] / rows["rest_games"]), levels


def main() -> int:
    if REPORT_PATH.exists():
        print(f"{REPORT_PATH.name} exists: the test has been run. Running it again is a new look.", file=sys.stderr)
        return 1
    model, cal, ramp = load_model(HOLDOUT_MODEL_PATH), load(FIT_PATH), load_ramp()
    with closing(connect()) as conn:
        games = games_frame(read_player_matches(conn), win_probabilities(conn))
        elo = FrozenElo(read_matches(conn), STAGE_A_CONFIG)
        lists, dob, reports = read_club_lists(conn), read_dates_of_birth(conn), read_injury_reports(conn)
    features = build_features(games, model.settings)
    done = Parallel(n_jobs=JOBS)(delayed(season_rows)(s, model, features, cal, games, lists, dob, elo, reports, ramp)
                                 for s in SEASONS)
    frame = pd.concat([rows for rows, _ in done], ignore_index=True)
    joblib.dump(frame, ROWS_PATH)
    level = gate_level(frame)
    base, cand = ("level", "low_level") if level["passed"] else ("base", "low_base")
    low = gate_low_minutes(frame, frame[base], frame[cand])
    report = {"run": date.today().isoformat(), "seasons": list(SEASONS), "rows": len(frame),
              "terms": getattr(cal.availability, "terms", "v1"), "level": level, "low_minutes": low,
              "league": [x for _, levels in done for x in levels]}
    REPORT_PATH.write_text(json.dumps(report, indent=2, default=float))
    print(json.dumps({"level": level, "low_minutes": low}, indent=2, default=float))
    cal.level, cal.low_minutes = level["passed"], low["passed"]
    save(cal, FIT_PATH)
    print(f"League level: {'ADOPTED' if cal.level else 'NOT ADOPTED'}. "
          f"Low-minutes games at half weight: {'ADOPTED' if cal.low_minutes else 'NOT ADOPTED'}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
