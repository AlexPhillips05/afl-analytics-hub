"""Check the Classic price formula and projected prices on 2025, the only season with every round's price. Run once: the
report is kept and a second run refuses. Needs load_classic_prices.py --history 2025.

Usage (from the repo root, data_pipeline venv active): python data_pipeline/check_classic_prices.py
"""
import json
import sys
from contextlib import closing
from datetime import date

import numpy as np

from db.classic import read_prices
from db.connection import connect
from db.fantasy_lists import read_club_lists, read_dates_of_birth
from db.injuries import read_injury_reports
from db.matches import read_matches
from db.player_matches import read_player_matches
from elo.tuned import STAGE_A_CONFIG
from fantasy.artifact import load as load_model
from fantasy.load import games_frame
from fantasy.ramp import load_ramp
from fantasy_classic.check import ROUNDS, formula_errors, verdict
from fantasy_classic.project import KEEP, project_prices
from fantasy_projection.calibration import FIT_PATH, adjustment, load
from fantasy_projection.live import read_new_player_data
from fantasy_projection.replay import FrozenElo
from fantasy_projection.season import simulated
from replay_fantasy_season import SIMULATIONS, _season_records
from train_fantasy import HOLDOUT_MODEL_PATH, win_probabilities

SEASON = 2025
REPORT_PATH = FIT_PATH.parent / "classic_prices_check.json"
SCORES_PATH = FIT_PATH.parent / "afl_fantasy_2025_players.json"


def main() -> int:
    if REPORT_PATH.exists():
        print(f"{REPORT_PATH.name} exists: this check is run once.", file=sys.stderr)
        return 1
    with closing(connect()) as conn:
        rounds = {r: read_prices(conn, SEASON, r)[1] for r in range(1, 26)}
        if not rounds[1]:
            print("No 2025 prices: run load_classic_prices.py --history 2025 first.", file=sys.stderr)
            return 1
        games = games_frame(read_player_matches(conn), win_probabilities(conn))
        elo = FrozenElo(read_matches(conn), STAGE_A_CONFIG)
        lists, dob, reports = read_club_lists(conn), read_dates_of_birth(conn), read_injury_reports(conn)
        cal = load(FIT_PATH)
        new = getattr(cal, "new_players", None)
        new_data = read_new_player_data(conn, games, lists, dob) if new else None
    model = load_model(HOLDOUT_MODEL_PATH)
    # the pre-season point only, made as the replay makes it
    [(inputs, _, _)] = _season_records(model, cal.availability, games, lists, dob, (SEASON,), elo, reports,
                                       cal.injury_table, load_ramp(), getattr(cal, "level", False),
                                       getattr(cal, "low_minutes", False), getattr(cal, "season_model", False),
                                       (new_data, new) if new else None, preseason_only=True)
    sim = simulated(inputs, cal.sigma, adjustment(cal), SIMULATIONS, tau=cal.tau, keep=KEEP)
    out = project_prices(inputs, sim, rounds[1], np.full((len(inputs.players), 5), np.nan), SEASON, 1)

    scores = {f"CD_I{p['id']}": {int(r): s for r, s in (p["stats"]["scores"] or {}).items()}
              for p in json.loads(SCORES_PATH.read_text())}
    actual: dict[str, dict[int, int]] = {}
    for r, prices in rounds.items():
        for player, price in prices.items():
            actual.setdefault(player, {})[r] = price
    frame = out.prices[out.prices["round"].isin(ROUNDS)].copy()
    frame["start"] = frame["player_id"].map(rounds[1])
    frame["real"] = [rounds[r + 1].get(p, np.nan) for p, r in zip(frame["player_id"], frame["round"])]
    result = verdict(formula_errors(actual, scores, out.magic), frame.dropna(subset=["real"]))
    result = {"checked": date.today().isoformat(), "season": SEASON, "priced": len(out.values),
              "magic": {str(r): round(m) for r, m in out.magic.items()}, **result}
    REPORT_PATH.write_text(json.dumps(result, indent=2))
    print(json.dumps(result, indent=2))
    print(f"Formula {'PASS' if result['formula']['pass'] else 'FAIL'}; beats no change "
          f"{'PASS' if result['better'] else 'FAIL'}; range {'PASS' if result['range'] else 'FAIL'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
